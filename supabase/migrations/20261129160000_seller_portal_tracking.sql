-- Read-only extension of the existing scoped portal. No service updates or permission changes.
begin isolation level repeatable read;
set local lock_timeout='5s';
create temporary table seller_portal_os_guard on commit drop as
select count(*) n,md5(coalesce(string_agg(md5(to_jsonb(o)::text),'' order by id),'')) fingerprint from public.service_orders o;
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
  if to_jsonb(v_order)->>'audit_off_at' is not null then raise exception 'OS não encontrada.'; end if;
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
    'laboratory_name', (select name from public.laboratories where id=v_order.laboratory_id),
    'lens_supplier_ref', v_order.lens_supplier_ref,
    'lens_expected_at', v_order.lens_expected_at,
    'lens_arrived_at', v_order.lens_arrived_at,
    'frame_state', to_jsonb(v_order)->>'frame_state',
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

do $$ declare original record; current_rows record; begin
select * into original from seller_portal_os_guard;
select count(*) n,md5(coalesce(string_agg(md5(to_jsonb(o)::text),'' order by id),'')) fingerprint into current_rows from public.service_orders o;
if original.n<>current_rows.n or original.fingerprint<>current_rows.fingerprint then raise exception 'Os serviços devem permanecer inalterados.'; end if;
end; $$;
commit;
