begin;

-- Keep existing queue permissions and rate limits. Allow a ZEISS batch only
-- for orders awaiting lenses in the agent's store.
do $migration$
declare
  fn text := pg_get_functiondef('public.enqueue_supplier_sync(uuid,uuid)'::regprocedure);
  guard text := $old$ if a.provider='zeiss' and p_order_id is null then raise exception 'Selecione uma OS para consultar na ZEISS.'; end if;$old$;
  filter text := '(p_order_id is null or s.id=p_order_id)';
begin
  if position(guard in fn)=0 or position(filter in fn)=0 then
    raise exception 'Unexpected supplier queue definition';
  end if;
  fn := replace(fn, guard, '');
  execute replace(fn, filter, filter || $new$
 and (a.provider<>'zeiss' or p_order_id is not null or (s.status='aguardando_lentes' and s.lens_arrived_at is null))$new$);
end;
$migration$;

commit;
