-- Amplia apenas a resposta da leitura existente; não grava OS nem altera permissões.
-- Uma consulta repetida com a mesma posição não entra em “Mudou hoje”.
begin;

create or replace function public.portal_orders_tracking(p_token text, p_ip_hash text, p_ids uuid[])
returns setof jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cred public.portal_credentials;
  v_today timestamptz := date_trunc('day', transaction_timestamp() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  v_cred := public.portal_credential(p_token, p_ip_hash);
  return query
  select jsonb_build_object(
    'id', o.id,
    'hidden', o.audit_off_at is not null,
    'frame_state', o.frame_state,
    'lens_arrived_at', o.lens_arrived_at,
    'lens_expected_at', o.lens_expected_at,
    'supplier_ref', coalesce(nullif(o.lens_supplier_ref, ''), nullif(snap.data->>'supplier_id', '')),
    'lab', case when v_cred.subject_type = 'seller' and o.audit_off_at is null and snap.collected_at is not null then jsonb_strip_nulls(jsonb_build_object(
      'stage', nullif(snap.data->>'last_stage', ''),
      'step', nullif(snap.data->'history'->-1->>'description', ''),
      'dispatched_at', nullif(snap.data->>'dispatched_at_raw', ''),
      'collected_at', snap.collected_at
    )) end,
    'external_moved_at', ext.moved_at,
    'medical_review_required', coalesce(o.medical_review_required, false),
    'medical_review_approved_at', o.medical_review_approved_at,
    'assistance_kind', o.assistance_kind,
    'followup_reason', o.followup_reason,
    'followup_note', o.followup_note,
    'followup_since', o.followup_since,
    'moved_at', (select max(h.created_at) from public.order_status_history h where h.order_id = o.id),
    'delivered_at', (select max(h.created_at) from public.order_status_history h where h.order_id = o.id and h.to_status = 'entregue')
  )
  from (
    select scoped.* from public.service_orders scoped
    where scoped.id = any(coalesce(p_ids, '{}'::uuid[]))
      and public.portal_can_see(v_cred, scoped)
  ) o
  left join lateral (
    select s.data, s.collected_at
    from public.supplier_order_snapshots s
    where s.order_id = o.id
    order by s.collected_at desc limit 1
  ) snap on true
  left join lateral (
    with recent as (
      (select s.collected_at, s.data from public.supplier_order_snapshots s
       where s.order_id = o.id and s.collected_at < v_today
         and v_cred.subject_type = 'seller' and o.audit_off_at is null
       order by s.collected_at desc limit 1)
      union all
      select s.collected_at, s.data from public.supplier_order_snapshots s
      where s.order_id = o.id and s.collected_at >= v_today
        and s.collected_at <= transaction_timestamp()
        and v_cred.subject_type = 'seller' and o.audit_off_at is null
    ), normalized as (
      select collected_at,
        nullif(lower(btrim(data->>'last_stage')), '') as stage,
        nullif(lower(btrim(data->'history'->-1->>'description')), '') as step,
        nullif(btrim(data->>'dispatched_at_raw'), '') is not null as dispatched
      from recent
    ), compare as (
      select collected_at, position, lag(position) over (order by collected_at) as previous
      from (
        select collected_at, jsonb_build_array(stage, step, dispatched) as position
        from normalized where stage is not null or step is not null or dispatched
      ) known
    )
    select max(collected_at) filter (where collected_at >= v_today and position is distinct from previous) as moved_at
    from compare
  ) ext on true;
end;
$$;

commit;
