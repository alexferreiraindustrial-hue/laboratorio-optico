-- Isolar a proteção de oito falhas consecutivas por lote, inclusive no cancelamento.
do $patch$
declare
  src text := pg_get_functiondef('public.finish_supplier_job(text,uuid,uuid,text,jsonb,integer,text)'::regprocedure);
  history text := 'where agent_id=a.id and completed_at is not null and status in (''success'',''inconclusive'')';
  stop_clause text := 'error_code=''round_stopped'' where agent_id=a.id and status=''pending''';
  scoped_history text := replace(history,'agent_id=a.id','agent_id=a.id and batch_id=j.batch_id');
  scoped_stop text := replace(stop_clause,'agent_id=a.id','agent_id=a.id and batch_id=j.batch_id');
begin
  if strpos(src,scoped_history)>0 and strpos(src,scoped_stop)>0 then return; end if;
  if array_length(string_to_array(src,history),1)<>2 or array_length(string_to_array(src,stop_clause),1)<>2 then
    raise exception 'Revisar definição de finish_supplier_job antes de atualizar';
  end if;
  execute replace(replace(src,history,scoped_history),stop_clause,scoped_stop);
end $patch$;
