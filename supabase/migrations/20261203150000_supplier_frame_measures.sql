begin;

do $migration$
declare
  fn text := pg_get_functiondef('public.assert_supplier_snapshot(jsonb)'::regprocedure);
  allowed text := '''prescription'',''products'',''history''';
  anchor text := '  for e in select key,value from jsonb_each(p_data->''prescription'') loop';
begin
  if position(allowed in fn)=0 or position(anchor in fn)=0 then
    raise exception 'Unexpected supplier snapshot validator definition';
  end if;
  fn := replace(fn, allowed, allowed || ',''frame_measures''');
  fn := replace(fn, anchor, $check$
  if p_data ? 'frame_measures' then
    if jsonb_typeof(p_data->'frame_measures') is distinct from 'object' then
      raise exception 'Medidas do aro inválidas.';
    end if;
    if exists(select 1 from jsonb_each(p_data->'frame_measures') f
      where f.key not in ('width','height','bridge','diagonal')
        or jsonb_typeof(f.value) <> 'string'
        or (f.value #>> '{}') !~* '^[0-9]{1,3}([.,][0-9]{1,3})?([[:space:]]*mm)?$') then
      raise exception 'Medida do aro não autorizada.';
    end if;
  end if;
$check$ || anchor);
  execute fn;
end
$migration$;

create function public.supplier_positions(p_order_ids uuid[])
returns table(order_id uuid, stage text, collected_at timestamptz)
language sql stable security invoker set search_path=public as $$
  select distinct on (s.order_id) s.order_id, nullif(btrim(s.data->>'last_stage'),''), s.collected_at
  from public.supplier_order_snapshots s
  where s.order_id = any(p_order_ids) and cardinality(p_order_ids) <= 400
  order by s.order_id, s.collected_at desc, s.id desc
$$;
revoke all on function public.supplier_positions(uuid[]) from public,anon;
grant execute on function public.supplier_positions(uuid[]) to authenticated;

commit;
