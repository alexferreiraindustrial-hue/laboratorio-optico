-- Sem backfill: preserva OS antigas, prazos, notas e posições físicas.
begin isolation level repeatable read;
set local lock_timeout='5s';
create temporary table direct_assembly_os_guard on commit drop as
select count(*) n,md5(coalesce(string_agg(md5(to_jsonb(o)::text),'' order by id),'')) fingerprint from public.service_orders o;

-- Mantém a implementação atual e todos os bloqueios de qualidade/permissão.
do $$
declare body text; signature regprocedure; old_rule text := '(v_from = ''aguardando_lentes'' and p_to in (''aguardando_montagem'', ''cancelado''))';
begin
 signature := 'public.change_order_status(uuid,text,text)'::regprocedure;
 body := pg_get_functiondef(signature);
 if position(old_rule in body)>0 then
   body := replace(body,old_rule,'(v_from = ''aguardando_lentes'' and p_to in (''aguardando_montagem'', ''em_montagem'', ''cancelado''))');
   execute body;
 elsif position('(v_from = ''aguardando_lentes'' and p_to in (''aguardando_montagem'', ''em_montagem'', ''cancelado''))' in body)=0 then
   raise exception 'Regra de movimentação mudou. Conferir antes de atualizar.';
 end if;
 foreach signature in array array['public.receive_order_lenses(uuid)'::regprocedure,'public.receive_order_frame(uuid,integer)'::regprocedure] loop
   body := pg_get_functiondef(signature);
   if position('''aguardando_montagem''' in body)>0 then
     body := replace(body,'''aguardando_montagem''','''em_montagem''');
     execute body;
   elsif position('''em_montagem''' in body)=0 then
     raise exception 'Recepção de lentes mudou. Conferir antes de atualizar.';
   end if;
 end loop;
end; $$;

do $$ declare original record; current_rows record; begin
 select * into original from direct_assembly_os_guard;
 select count(*) n,md5(coalesce(string_agg(md5(to_jsonb(o)::text),'' order by id),'')) fingerprint into current_rows from public.service_orders o;
 if original.n<>current_rows.n or original.fingerprint<>current_rows.fingerprint then raise exception 'Os serviços existentes não podem ser alterados pela migração.'; end if;
end; $$;
commit;
