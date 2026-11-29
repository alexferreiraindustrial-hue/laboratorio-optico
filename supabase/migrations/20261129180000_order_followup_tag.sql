-- Etiqueta "Em acompanhamento" na OS e dados extras para o app da vendedora.
-- Somente acrescenta colunas, uma tabela de histórico e funções.
-- Nenhuma OS, coluna ou histórico existente é apagado ou alterado.
begin;
set local lock_timeout = '5s';

alter table public.service_orders
  add column if not exists followup_reason text
    check (followup_reason is null or followup_reason in ('ar_craquelado', 'bloqueio_medico', 'atraso', 'garantia', 'outro')),
  add column if not exists followup_note text
    check (followup_note is null or length(followup_note) <= 500),
  add column if not exists followup_since timestamptz,
  add column if not exists followup_by uuid references public.profiles(id);

create table if not exists public.order_followup_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.service_orders(id) on delete restrict,
  action text not null check (action in ('marcar', 'atualizar', 'encerrar')),
  reason text,
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) default auth.uid()
);
create index if not exists order_followup_events_order_idx on public.order_followup_events(order_id, created_at desc);
alter table public.order_followup_events enable row level security;
drop policy if exists order_followup_events_read on public.order_followup_events;
create policy order_followup_events_read on public.order_followup_events
  for select to authenticated using (public.current_app_role() is not null);

-- As colunas da etiqueta só mudam pelas funções abaixo.
create or replace function public.guard_order_followup() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.followup_reason is distinct from old.followup_reason
      or new.followup_note is distinct from old.followup_note
      or new.followup_since is distinct from old.followup_since
      or new.followup_by is distinct from old.followup_by)
     and current_setting('app.followup_write', true) is distinct from 'on' then
    raise exception 'Use o botão Em acompanhamento para alterar a etiqueta.';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_followup_guard on public.service_orders;
create trigger orders_followup_guard before update on public.service_orders
  for each row execute function public.guard_order_followup();

create or replace function public.set_order_followup(p_order_id uuid, p_reason text, p_note text default null)
returns public.service_orders
language plpgsql security definer set search_path = public as $$
declare
  o public.service_orders;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_action text;
begin
  if auth.uid() is null or coalesce(public.current_app_role(), '') not in ('admin', 'gestor', 'montador', 'estoquista') then
    raise exception 'Sem permissão para colocar a OS em acompanhamento.';
  end if;
  if p_reason is null or p_reason not in ('ar_craquelado', 'bloqueio_medico', 'atraso', 'garantia', 'outro') then
    raise exception 'Escolha o motivo do acompanhamento.';
  end if;
  if p_reason = 'outro' and v_note is null then
    raise exception 'Escreva o motivo na observação.';
  end if;
  if length(coalesce(v_note, '')) > 500 then raise exception 'Observação com mais de 500 caracteres.'; end if;
  select * into o from public.service_orders where id = p_order_id for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  v_action := case when o.followup_reason is null then 'marcar' else 'atualizar' end;
  perform set_config('app.followup_write', 'on', true);
  update public.service_orders
     set followup_reason = p_reason,
         followup_note = v_note,
         followup_since = coalesce(o.followup_since, now()),
         followup_by = auth.uid()
   where id = p_order_id
   returning * into o;
  perform set_config('app.followup_write', 'off', true);
  insert into public.order_followup_events(order_id, action, reason, note) values (p_order_id, v_action, p_reason, v_note);
  return o;
end;
$$;

create or replace function public.clear_order_followup(p_order_id uuid, p_note text default null)
returns public.service_orders
language plpgsql security definer set search_path = public as $$
declare
  o public.service_orders;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or coalesce(public.current_app_role(), '') not in ('admin', 'gestor', 'montador', 'estoquista') then
    raise exception 'Sem permissão para tirar a OS do acompanhamento.';
  end if;
  select * into o from public.service_orders where id = p_order_id for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  if o.followup_reason is null then return o; end if;
  insert into public.order_followup_events(order_id, action, reason, note)
    values (p_order_id, 'encerrar', o.followup_reason, coalesce(v_note, o.followup_note));
  perform set_config('app.followup_write', 'on', true);
  update public.service_orders
     set followup_reason = null, followup_note = null, followup_since = null, followup_by = auth.uid()
   where id = p_order_id
   returning * into o;
  perform set_config('app.followup_write', 'off', true);
  return o;
end;
$$;

-- Resumo do laboratório externo que a vendedora pode ver (sem conta, valores ou receita).
create or replace function public.portal_supplier_summary(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'provider', s.provider,
    'collected_at', s.collected_at,
    'last_stage', s.data->>'last_stage',
    'ordered_at', s.data->>'ordered_at_raw',
    'expected_delivery', s.data->>'expected_delivery_raw',
    'dispatched_at', s.data->>'dispatched_at_raw',
    'invoiced_at', s.data->>'invoiced_at_raw',
    'observation', s.data->>'observation',
    'products', (select jsonb_agg(p->>'description') from jsonb_array_elements(coalesce(s.data->'products', '[]'::jsonb)) p where nullif(p->>'description', '') is not null),
    'history', (select jsonb_agg(h order by n desc) from (
        select jsonb_strip_nulls(jsonb_build_object('local', x->>'local', 'description', x->>'description', 'date', x->>'date_raw', 'time', x->>'time_raw')) h, n
        from jsonb_array_elements(coalesce(s.data->'history', '[]'::jsonb)) with ordinality t(x, n)
        order by n desc limit 8) hh)
  ))
  from public.supplier_order_snapshots s
  where s.order_id = p_order_id
  order by s.collected_at desc
  limit 1
$$;
revoke all on function public.portal_supplier_summary(uuid) from public, anon, authenticated;

-- Dados extras da lista da vendedora (somente as OS que ela já pode ver).
create or replace function public.portal_orders_tracking(p_token text, p_ip_hash text, p_ids uuid[])
returns setof jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cred public.portal_credentials;
begin
  v_cred := public.portal_credential(p_token, p_ip_hash);
  return query
  select jsonb_build_object(
    'id', o.id,
    'hidden', o.audit_off_at is not null,
    'frame_state', o.frame_state,
    'lens_arrived_at', o.lens_arrived_at,
    'medical_review_required', coalesce(o.medical_review_required, false),
    'medical_review_approved_at', o.medical_review_approved_at,
    'assistance_kind', o.assistance_kind,
    'followup_reason', o.followup_reason,
    'followup_note', o.followup_note,
    'followup_since', o.followup_since,
    'moved_at', (select max(h.created_at) from public.order_status_history h where h.order_id = o.id),
    'delivered_at', (select max(h.created_at) from public.order_status_history h where h.order_id = o.id and h.to_status = 'entregue')
  )
  from public.service_orders o
  where o.id = any(coalesce(p_ids, '{}'::uuid[]))
    and public.portal_can_see(v_cred, o);
end;
$$;
revoke all on function public.portal_orders_tracking(text, text, uuid[]) from public;
grant execute on function public.portal_orders_tracking(text, text, uuid[]) to anon, authenticated;

-- Detalhe da OS no portal: mesmo conteúdo de antes + acompanhamento, médico, assistência e laboratório externo.
create or replace function public.portal_order_detail(p_token text, p_ip_hash text, p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cred public.portal_credentials;
  v_order public.service_orders;
  v_seller text;
  v_store text;
begin
  v_cred := public.portal_credential(p_token, p_ip_hash);
  select * into v_order from public.service_orders where id = p_order_id;
  if not found or not public.portal_can_see(v_cred, v_order) then
    raise exception 'OS não encontrada.';
  end if;
  if v_order.audit_off_at is not null then raise exception 'OS não encontrada.'; end if;
  select name into v_seller from public.sellers where id = v_order.seller_id;
  select trade_name into v_store from public.stores where id = v_order.store_id;
  return jsonb_build_object(
    'id', v_order.id,
    'number', v_order.number,
    'client_name', v_order.client_name,
    'external_order_id', v_order.external_order_id,
    'seller_name', v_seller,
    'store_name', v_store,
    'entered_at', v_order.entered_at,
    'due_at', v_order.due_at,
    'status', v_order.status,
    'service_description', v_order.service_description,
    'priority', v_order.priority,
    'laboratory_name', (select name from public.laboratories where id = v_order.laboratory_id),
    'lens_supplier_ref', v_order.lens_supplier_ref,
    'lens_expected_at', v_order.lens_expected_at,
    'lens_arrived_at', v_order.lens_arrived_at,
    'frame_state', v_order.frame_state,
    'medical_review_required', coalesce(v_order.medical_review_required, false),
    'medical_review_approved_at', v_order.medical_review_approved_at,
    'assistance_kind', v_order.assistance_kind,
    'assistance_origin_number', (select number from public.service_orders where id = v_order.assistance_origin_order_id),
    'followup_reason', v_order.followup_reason,
    'followup_note', v_order.followup_note,
    'followup_since', v_order.followup_since,
    'supplier', public.portal_supplier_summary(v_order.id),
    'lens_spec', jsonb_strip_nulls(jsonb_build_object(
      'od_sphere',v_order.lens_spec->>'od_sphere','od_cylinder',v_order.lens_spec->>'od_cylinder','od_axis',v_order.lens_spec->>'od_axis',
      'oe_sphere',v_order.lens_spec->>'oe_sphere','oe_cylinder',v_order.lens_spec->>'oe_cylinder','oe_axis',v_order.lens_spec->>'oe_axis',
      'addition',v_order.lens_spec->>'addition','frame',v_order.lens_spec->>'frame')),
    'late', v_order.due_at is not null and v_order.due_at < now() and v_order.status not in ('entregue', 'cancelado'),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'from_status', h.from_status,
        'to_status', h.to_status,
        'created_at', h.created_at
      ) order by h.created_at)
      from public.order_status_history h
      where h.order_id = v_order.id
    ), '[]'::jsonb),
    'followup_history', coalesce((
      select jsonb_agg(jsonb_build_object('action', e.action, 'reason', e.reason, 'note', e.note, 'created_at', e.created_at) order by e.created_at)
      from public.order_followup_events e where e.order_id = v_order.id
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(item order by created_at)
      from (
        select jsonb_build_object(
          'id', m.id,
          'sender_kind', m.sender_kind,
          'sender_label', m.sender_label,
          'body', m.body,
          'status', m.status,
          'created_at', m.created_at,
          'reply_body', m.reply_body,
          'replied_at', m.replied_at
        ) as item,
        m.created_at
        from public.order_messages m
        where m.order_id = v_order.id
        union all
        select jsonb_build_object(
          'id', c.id,
          'sender_kind', c.author_kind,
          'sender_label', c.author_label,
          'body', coalesce(nullif(btrim(c.body), ''), 'Áudio'),
          'status', 'chat',
          'created_at', c.created_at,
          'reply_body', null,
          'replied_at', null
        ),
        c.created_at
        from public.order_chat_messages c
        where c.order_id = v_order.id
      ) thread
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.set_order_followup(uuid, text, text) from public, anon;
revoke all on function public.clear_order_followup(uuid, text) from public, anon;
grant execute on function public.set_order_followup(uuid, text, text) to authenticated;
grant execute on function public.clear_order_followup(uuid, text) to authenticated;

commit;
