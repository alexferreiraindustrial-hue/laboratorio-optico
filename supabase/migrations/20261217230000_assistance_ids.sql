-- Assistência com ID antigo e ID novo, sem prazo e sem exigir que a OS antiga exista no sistema.
-- Só acrescenta uma coluna e uma função: nenhuma OS existente é alterada.
begin;
set local lock_timeout = '5s';

alter table public.service_orders add column if not exists assistance_original_number text
  check (assistance_original_number is null or char_length(assistance_original_number) between 1 and 80);

-- O ID novo vira o número da OS: é ele que a etiqueta, o bipe, a conferência e a consulta ao laboratório usam.
create or replace function public.register_assistance(
  p_kind text, p_description text, p_old_number text, p_new_number text, p_client_name text,
  p_laboratory_id uuid, p_needs_lenses boolean, p_medical_required boolean, p_convert boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_old text := nullif(btrim(coalesce(p_old_number, '')), '');
  v_new text := nullif(btrim(coalesce(p_new_number, '')), '');
  v_client text := nullif(btrim(coalesce(p_client_name, '')), '');
  v_detail text := nullif(btrim(coalesce(p_description, '')), '');
  v_label text := case p_kind when 'ar_craquelado' then 'AR craquelado' when 'lente_riscada' then 'Lente riscada' when 'nao_adaptacao' then 'Não adaptação'
    when 'armacao' then 'Problema na armação' when 'garantia' then 'Garantia' when 'refacao' then 'Refação' when 'prescricao' then 'Alteração de prescrição' when 'outro' then 'Assistência' end;
  v_seller uuid;
  v_store uuid;
  v_original public.service_orders;
  v_existing public.service_orders;
  o public.service_orders;
begin
  if auth.uid() is null or coalesce(public.current_app_role(), '') not in ('admin', 'gestor', 'montador') then raise exception 'Sem permissão.'; end if;
  if v_label is null then raise exception 'Escolha o tipo de assistência.'; end if;
  if v_old is null and v_new is null and v_client is null then raise exception 'Informe o ID antigo, o ID novo ou o cliente.'; end if;
  if char_length(v_old) > 80 or char_length(v_new) > 80 then raise exception 'O ID deve ter até 80 caracteres.'; end if;
  if char_length(v_detail) > 450 then raise exception 'Descreva a assistência em até 450 caracteres.'; end if;
  if v_new = v_old then v_new := null; end if;
  select id into v_seller from public.sellers where is_manager and active order by created_at limit 1;
  if v_seller is null then raise exception 'O cadastro da gestora está inativo. Reative em Vendedores.'; end if;

  -- A OS antiga é só uma referência: se não estiver no sistema, guarda o número e segue.
  if v_old is not null then
    select * into v_original from public.service_orders where number = v_old or external_order_id = v_old
      order by (number = v_old) desc, created_at desc limit 1;
  end if;

  if v_new is not null then
    select * into v_existing from public.service_orders where number = v_new or external_order_id = v_new
      order by (number = v_new) desc, created_at desc limit 1 for update;
  end if;
  if v_existing.id is not null then
    if not coalesce(p_convert, false) or v_existing.status in ('entregue', 'cancelado') or v_existing.assistance_kind is not null then
      return jsonb_build_object('duplicate', true, 'id', v_existing.id, 'number', v_new, 'client_name', v_existing.client_name,
        'can_convert', v_existing.status not in ('entregue', 'cancelado') and v_existing.assistance_kind is null);
    end if;
    perform set_config('app.followup_write', 'on', true);
    update public.service_orders set assistance_kind = p_kind, assistance_origin_order_id = case when v_original.id <> v_existing.id then v_original.id end,
      assistance_original_number = v_old, due_at = null, updated_by = auth.uid()
    where id = v_existing.id returning * into o;
    perform set_config('app.followup_write', 'off', true);
  else
    select link.store_id into v_store from public.seller_stores link join public.stores st on st.id = link.store_id and st.active
      where link.seller_id = v_seller and link.store_id = v_original.store_id;
    select * into o from public.create_service_order(
      coalesce(v_client, v_original.client_name, 'OS ' || coalesce(v_old, v_new)), v_seller,
      coalesce(v_original.laboratory_id, p_laboratory_id), now(), null,
      case when v_old is not null then 'Assistência da OS ' || v_old end,
      case when p_kind = 'outro' then coalesce(v_detail, v_label) else concat_ws(' · ', v_label, v_detail) end,
      v_new, 'normal', case when coalesce(p_needs_lenses, true) then 'aguardando_lentes' else 'aguardando_montagem' end, '{}'::jsonb, v_store);
    perform set_config('app.followup_write', 'on', true);
    update public.service_orders set assistance_kind = p_kind, assistance_origin_order_id = v_original.id, assistance_original_number = v_old,
      medical_review_required = coalesce(p_medical_required, false), updated_by = auth.uid()
    where id = o.id returning * into o;
    perform set_config('app.followup_write', 'off', true);
  end if;

  insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
  values (o.id, o.status, o.status, left('Assistência registrada: ' || concat_ws(' · ', v_label, v_detail, 'ID antigo ' || v_old, 'ID novo ' || v_new), 1000), auth.uid());
  return jsonb_build_object('duplicate', false, 'id', o.id, 'number', coalesce(v_new, o.number), 'client_name', o.client_name, 'linked', o.assistance_origin_order_id is not null);
end;
$$;

revoke all on function public.register_assistance(text, text, text, text, text, uuid, boolean, boolean, boolean) from public, anon;
grant execute on function public.register_assistance(text, text, text, text, text, uuid, boolean, boolean, boolean) to authenticated;

commit;
