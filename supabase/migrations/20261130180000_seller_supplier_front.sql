-- App/portal da vendedora: na frente do cartão, previsão do laboratório, prazo do cliente
-- e o número do pedido no laboratório externo (vem do robô do fornecedor).
-- Só substitui funções de leitura; nenhum dado é alterado.
begin;

create or replace function public.portal_supplier_summary(p_order_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'provider', s.provider,
    'order_ref', nullif(s.data->>'supplier_id', ''),
    'shipment_number', s.data->>'shipment_number',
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
    'lens_expected_at', o.lens_expected_at,
    'supplier_ref', coalesce(nullif(o.lens_supplier_ref, ''), (select nullif(s.data->>'supplier_id', '') from public.supplier_order_snapshots s where s.order_id = o.id order by s.collected_at desc limit 1)),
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

commit;
