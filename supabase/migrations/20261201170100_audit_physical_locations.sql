begin;

-- Audit only physical locations. Keep an order that left for the doctor or
-- was delivered after the session began out of the off operation as well.
do $migration$
declare
  target regprocedure;
  fn text;
  old_filter text := $old$o.status not in ('entregue', 'cancelado')$old$;
  locations text := $new$o.status in ('aguardando_lentes', 'aguardando_montagem', 'em_montagem', 'em_correcao', 'pronto')$new$;
begin
  foreach target in array array[
    'public.start_general_audit()'::regprocedure,
    'public.start_general_audit_standby()'::regprocedure,
    'public.finish_general_audit(uuid[])'::regprocedure
  ] loop
    fn := pg_get_functiondef(target);
    if position(old_filter in fn)=0 then
      raise exception 'Unexpected audit definition: %', target;
    end if;
    execute replace(fn, old_filter, locations);
  end loop;
end;
$migration$;

-- Restore medical orders put in standby by the currently open audit only.
with restored as (
  update public.service_orders o
  set audit_off_at = null, audit_off_by = null
  from public.audit_session_orders m
  join public.audit_sessions a on a.id = m.session_id
  where m.order_id = o.id
    and a.finished_at is null and a.standby and m.found_at is null
    and o.status = 'em_conferencia'
    and o.audit_off_at = a.started_at and o.audit_off_by = a.started_by
  returning o.id, o.status, a.started_by
)
insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
select id, status, status, 'Auditoria: OS no médico retirada do standby', started_by
from restored;

commit;
