begin;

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
    'supplier_order_confirmed', case when o.status = 'aguardando_lentes' then
      exists (
        select 1 from public.supplier_order_snapshots s
        where s.order_id = o.id
          and nullif(trim(s.data->>'ordered_at_raw'), '') is not null
      )
    end,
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
    'assistance_reference', v_order.assistance_reference,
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

commit;
