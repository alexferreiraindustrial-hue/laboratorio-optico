-- Assistência em nome da gestora: sem prazo, com o tempo no laboratório.
-- Cria o cadastro "Gestora Vanessa"; nenhuma OS existente é alterada.
begin;
set local lock_timeout = '5s';

alter table public.sellers add column if not exists is_manager boolean not null default false;

alter table public.service_orders drop constraint if exists service_orders_assistance_kind_check;
alter table public.service_orders add constraint service_orders_assistance_kind_check
  check (assistance_kind in ('garantia', 'refacao', 'prescricao', 'outro', 'ar_craquelado', 'lente_riscada', 'nao_adaptacao', 'armacao'));

insert into public.sellers (name, is_manager, notes)
select 'Gestora Vanessa', true, 'Serviços neste nome são assistência: sem prazo, contam o tempo no laboratório.'
where not exists (select 1 from public.sellers where is_manager);
insert into public.seller_stores (seller_id, store_id)
select s.id, st.id from public.sellers s cross join public.stores st where s.is_manager and st.active
on conflict (seller_id, store_id) do nothing;

-- Vale para qualquer tela ou aplicativo: serviço no nome da gestora é assistência e não tem prazo.
-- O nome começa com "zz" para rodar depois das travas que já existem.
create or replace function public.apply_manager_assistance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.seller_id is not null and exists (select 1 from public.sellers where id = new.seller_id and is_manager) then
    new.assistance_kind := coalesce(new.assistance_kind, 'outro');
    new.due_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_zz_manager_assistance on public.service_orders;
create trigger orders_zz_manager_assistance before insert or update of seller_id, due_at, assistance_kind on public.service_orders
  for each row execute function public.apply_manager_assistance();

create or replace function public.create_manager_assistance(
  p_seller_id uuid, p_kind text, p_description text, p_client_name text, p_reference text,
  p_laboratory_id uuid, p_needs_lenses boolean, p_medical_required boolean
) returns public.service_orders
language plpgsql security definer set search_path = public as $$
declare
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_detail text := nullif(btrim(coalesce(p_description, '')), '');
  v_label text := case p_kind when 'ar_craquelado' then 'AR craquelado' when 'lente_riscada' then 'Lente riscada' when 'nao_adaptacao' then 'Não adaptação'
    when 'armacao' then 'Problema na armação' when 'garantia' then 'Garantia' when 'refacao' then 'Refação' when 'prescricao' then 'Alteração de prescrição' when 'outro' then 'Assistência' end;
  v_matches integer := 0;
  v_original public.service_orders;
  v_store uuid;
  o public.service_orders;
begin
  if auth.uid() is null or coalesce(public.current_app_role(), '') not in ('admin', 'gestor', 'montador') then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from public.sellers where id = p_seller_id and is_manager and active) then raise exception 'Escolha a gestora para registrar a assistência.'; end if;
  if v_label is null then raise exception 'Escolha o tipo de assistência.'; end if;
  if p_kind = 'outro' and char_length(coalesce(v_detail, '')) < 3 then raise exception 'Escreva qual é a assistência.'; end if;
  if char_length(v_detail) > 450 then raise exception 'Descreva a assistência em até 450 caracteres.'; end if;
  if char_length(v_ref) > 80 then raise exception 'O número da OS deve ter até 80 caracteres.'; end if;
  if p_needs_lenses is null then raise exception 'Informe se precisa de lente nova.'; end if;

  if v_ref is not null then
    select count(*) into v_matches from public.service_orders where number = v_ref or external_order_id = v_ref;
    if v_matches > 1 then raise exception 'Mais de uma OS usa o número %. Informe o número exato da OS.', v_ref; end if;
    if v_matches = 1 then select * into v_original from public.service_orders where number = v_ref or external_order_id = v_ref; end if;
  end if;
  if v_original.id is null and nullif(btrim(coalesce(p_client_name, '')), '') is null and v_ref is null then raise exception 'Informe o cliente ou o número da OS.'; end if;
  -- Mantém a loja da OS original; sem ela, não inventa uma loja.
  select link.store_id into v_store from public.seller_stores link join public.stores st on st.id = link.store_id and st.active
    where link.seller_id = p_seller_id and link.store_id = v_original.store_id;

  -- Com OS original, a assistência ganha número próprio; sem ela, usa o número informado.
  select * into o from public.create_service_order(
    coalesce(nullif(btrim(coalesce(p_client_name, '')), ''), v_original.client_name, 'OS ' || v_ref),
    p_seller_id, coalesce(v_original.laboratory_id, p_laboratory_id), now(), null,
    case when v_original.id is not null then 'Assistência da OS ' || v_original.number end,
    case when p_kind = 'outro' then v_detail else concat_ws(' · ', v_label, v_detail) end,
    case when v_original.id is null then v_ref end, 'normal',
    case when p_needs_lenses then 'aguardando_lentes' else 'aguardando_montagem' end, '{}'::jsonb, v_store);

  perform set_config('app.followup_write', 'on', true);
  update public.service_orders set assistance_kind = p_kind, assistance_origin_order_id = v_original.id,
    medical_review_required = coalesce(p_medical_required, false), updated_by = auth.uid()
  where id = o.id returning * into o;
  perform set_config('app.followup_write', 'off', true);
  insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
  values (o.id, o.status, o.status, 'Assistência registrada: ' || o.service_description || coalesce(' · OS original ' || v_original.number, ''), auth.uid());
  return o;
end;
$$;

-- Painel da gerente: diz quem é a gestora, o que é a assistência, quando ficou pronta e em que etapa a lente está no laboratório externo.
create or replace function public.manager_overview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_name text := public.manager_session_name(p_token);
begin
  if v_name is null then return null; end if;
  return jsonb_build_object(
    'name', v_name,
    'sellers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'manager', s.is_manager) order by s.name) from public.sellers s where s.active), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'number', o.number, 'client_name', o.client_name, 'external_order_id', o.external_order_id, 'service_description', o.service_description,
      'seller_id', o.seller_id, 'seller_name', s.name, 'store_name', st.trade_name,
      'entered_at', o.entered_at, 'due_at', o.due_at, 'completed_at', o.completed_at, 'status', o.status, 'priority', o.priority,
      'late', o.due_at is not null and o.due_at < now() and o.status <> 'entregue',
      'frame_state', o.frame_state, 'lens_arrived_at', o.lens_arrived_at, 'lens_expected_at', o.lens_expected_at,
      'supplier_ref', coalesce(nullif(o.lens_supplier_ref, ''), snap.ref),
      'medical_review_required', coalesce(o.medical_review_required, false), 'medical_review_approved_at', o.medical_review_approved_at,
      'assistance_kind', o.assistance_kind, 'followup_reason', o.followup_reason, 'followup_note', o.followup_note, 'followup_since', o.followup_since,
      'lab', snap.lab, 'delivered_at', done.at
    ) order by o.due_at nulls last, o.entered_at)
    from public.service_orders o
    left join public.sellers s on s.id = o.seller_id
    left join public.stores st on st.id = o.store_id
    left join lateral (select max(h.created_at) as at from public.order_status_history h where h.order_id = o.id and h.to_status = 'entregue') done on o.status = 'entregue'
    left join lateral (select nullif(x.data->>'supplier_id', '') as ref, jsonb_build_object('stage', x.data->>'last_stage', 'step', x.data->'history'->-1->>'description',
      'dispatched_at', nullif(x.data->>'dispatched_at_raw', ''), 'collected_at', x.collected_at) as lab from public.supplier_order_snapshots x where x.order_id = o.id order by x.collected_at desc limit 1) snap on true
    where o.audit_off_at is null and (o.status not in ('entregue', 'cancelado') or (o.status = 'entregue' and done.at > now() - interval '30 days'))), '[]'::jsonb));
end;
$$;

revoke all on function public.apply_manager_assistance(), public.create_manager_assistance(uuid, text, text, text, text, uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.create_manager_assistance(uuid, text, text, text, text, uuid, boolean, boolean) to authenticated;

commit;
