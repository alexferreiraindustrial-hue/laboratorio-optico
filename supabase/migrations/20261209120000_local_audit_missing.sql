create function public.mark_local_audit_missing(p_orders jsonb)
returns uuid[]
language plpgsql security definer set search_path = public as $$
declare
  changed uuid[];
begin
  if auth.uid() is null or coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then
    raise exception 'Somente administrador ou gestor pode colocar OS em Off.';
  end if;

  with selected as (
    select distinct id, updated_at
    from jsonb_to_recordset(p_orders) as request(id uuid, updated_at timestamptz)
  ), updated as (
    update public.service_orders as o
    set audit_off_at = now(), audit_off_by = auth.uid()
    from selected
    where o.id = selected.id and o.updated_at = selected.updated_at
      and o.audit_off_at is null
      and o.status in ('aguardando_lentes', 'aguardando_montagem', 'em_montagem', 'em_correcao', 'em_conferencia', 'pronto')
    returning o.id, o.status
  ), logged as (
    insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
    select id, status, status, 'Auditoria por local: OS não encontrada, colocada em Off', auth.uid()
    from updated
    returning order_id
  )
  select coalesce(array_agg(order_id), '{}'::uuid[]) into changed from logged;
  return changed;
end;
$$;

revoke all on function public.mark_local_audit_missing(jsonb) from public, anon;
grant execute on function public.mark_local_audit_missing(jsonb) to authenticated;
