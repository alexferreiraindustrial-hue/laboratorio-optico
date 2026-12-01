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

commit;
