-- Robô no PC da loja: consulta automática, OS sem loja e previsão da ZEISS.
-- Nenhuma OS existente é alterada. Robôs já vinculados continuam no modo manual.
begin;
set local lock_timeout='5s';

alter table public.supplier_agents
 add column if not exists auto_sync boolean not null default false,
 add column if not exists last_auto_at timestamptz;
grant select(auto_sync,last_auto_at) on public.supplier_agents to authenticated;

-- OS sem loja só entra quando existe uma única loja ativa: não há dúvida de qual conta usar.
create or replace function public.supplier_store_matches(p_order_store uuid,p_store uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select p_order_store=p_store or (p_order_store is null and (select count(*) from public.stores where active)=1
  and exists(select 1 from public.stores where id=p_store and active))
$$;
revoke all on function public.supplier_store_matches(uuid,uuid) from public,anon,authenticated;

create or replace function pg_temp.patch_function(p_signature text,p_old text,p_new text) returns void language plpgsql as $$
declare body text:=pg_get_functiondef(p_signature::regprocedure);
begin
 if position(p_old in body)=0 then raise exception 'A função % mudou. Conferir antes de atualizar.',p_signature; end if;
 execute replace(body,p_old,p_new);
end;$$;

select pg_temp.patch_function('public.supplier_order_eligible(uuid,uuid,text)','o.store_id=p_store','public.supplier_store_matches(o.store_id,p_store)');
select pg_temp.patch_function('public.supplier_provider_order_eligible(uuid,uuid,text,text)','join public.stores s on s.id=o.store_id and s.active','join public.stores s on s.id=p_store and s.active');
select pg_temp.patch_function('public.supplier_provider_order_eligible(uuid,uuid,text,text)','o.store_id=p_store','public.supplier_store_matches(o.store_id,p_store)');

create or replace function public.set_supplier_agent_auto(p_agent_id uuid,p_auto boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor') then raise exception 'Somente gestor pode mudar o modo do robô.'; end if;
 if p_auto is null then raise exception 'Informe a ação.'; end if;
 update public.supplier_agents set auto_sync=p_auto,last_auto_at=null where id=p_agent_id and active;
 if not found then raise exception 'Robô não encontrado.'; end if;
 if p_auto then perform public.set_supplier_agent_paused(p_agent_id,false); end if;
end;$$;
revoke all on function public.set_supplier_agent_auto(uuid,boolean) from public,anon;
grant execute on function public.set_supplier_agent_auto(uuid,boolean) to authenticated;

-- Monta a lista sozinho: entre 7h e 19h59 (Brasília), no máximo uma rodada a cada 4 horas.
create or replace function public.supplier_auto_enqueue(p_agent_id uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; b uuid; o record; n integer:=0;
begin
 select * into a from public.supplier_agents where id=p_agent_id and active and auto_sync and not paused for update;
 if not found or a.last_auto_at>now()-interval '4 hours'
  or extract(hour from now() at time zone 'America/Sao_Paulo') not between 7 and 19 then return 0; end if;
 update public.supplier_agents set last_auto_at=now() where id=a.id;
 for o in select s.id,case when a.provider='zeiss' then upper(public.supplier_order_reference(s.number,s.external_order_id,s.lens_supplier_ref)) else public.supplier_order_reference(s.number,s.external_order_id,s.lens_supplier_ref) end ref
  from public.service_orders s where s.status='aguardando_lentes' and s.lens_arrived_at is null
  and public.supplier_provider_order_eligible(s.id,a.store_id,a.provider)
  and not exists(select 1 from public.supplier_order_snapshots h where h.order_id=s.id and h.provider=a.provider and h.collected_at>now()-interval '3 hours')
  and not exists(select 1 from public.supplier_sync_jobs j where j.order_id=s.id and j.provider=a.provider and j.status in ('pending','running'))
  order by s.due_at nulls last,s.created_at limit 100 loop
  if b is null then insert into public.supplier_sync_batches(agent_id,requested_by) values(a.id,a.created_by) returning id into b; end if;
  insert into public.supplier_sync_jobs(batch_id,agent_id,order_id,provider,query_ref,requested_by) values(b,a.id,o.id,a.provider,o.ref,a.created_by) on conflict do nothing;
  if found then n:=n+1; end if;
 end loop;
 return n;
end;$$;
revoke all on function public.supplier_auto_enqueue(uuid) from public,anon,authenticated;

select pg_temp.patch_function('public.claim_supplier_job(text)',
 ' if a.paused or a.blocked_until>now()',
 $new$ if a.auto_sync and a.paused and a.phase='rate_limited' and coalesce(a.blocked_until,now())<=now() and coalesce(l.blocked_until,now())<=now() then
  update public.supplier_agents set paused=false,phase='browser_open',last_error_code=null where id=a.id returning * into a;
 end if;
 if a.paused or a.blocked_until>now()$new$);
select pg_temp.patch_function('public.claim_supplier_job(text)',
 'attempts<2;',
 $new$attempts<2;
 if a.auto_sync and not exists(select 1 from public.supplier_sync_jobs where agent_id=a.id and status='pending') then perform public.supplier_auto_enqueue(a.id); end if;$new$);

-- No modo automático o robô volta sozinho depois do login. A pausa feita por uma pessoa é mantida.
create or replace function public.supplier_agent_heartbeat(p_token text,p_phase text,p_job_id uuid default null,p_lease_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents;
begin
 a:=public.supplier_agent_auth(p_token);
 if p_phase not in ('browser_open','needs_auth','needs_review','rate_limited','paused','working') then raise exception 'Estado inválido.'; end if;
 update public.supplier_agents x set last_seen_at=now(),
  paused=case when not x.auto_sync then x.paused or p_phase in ('needs_auth','needs_review','rate_limited')
   when x.paused and x.phase='needs_auth' and p_phase='browser_open' then false
   else x.paused or p_phase in ('needs_auth','rate_limited') end,
  phase=case when x.auto_sync and x.paused and (x.phase='paused' or (x.phase<>'needs_auth' and p_phase in ('browser_open','needs_auth'))) then x.phase else p_phase end,
  last_error_code=case when x.auto_sync and x.paused and x.phase='needs_auth' and p_phase='browser_open' then null else x.last_error_code end
  where x.id=a.id returning * into a;
 if p_job_id is not null then update public.supplier_sync_jobs set lease_until=now()+interval '2 minutes' where id=p_job_id and agent_id=a.id and lease_id=p_lease_id and status='running'; end if;
 return jsonb_build_object('ok',true,'paused',a.paused);
end;$$;

-- Login vencido devolve a OS para a fila. Pedido não localizado não para o robô;
-- oito seguidos encerram só a rodada atual (portal fora do ar ou tela diferente).
select pg_temp.patch_function('public.finish_supplier_job(text,uuid,uuid,text,jsonb,integer,text)',
 $old$ if p_outcome='found' then$old$,
 $new$ if a.auto_sync and p_outcome='needs_auth' then
  update public.supplier_sync_jobs set status='pending',attempts=greatest(attempts-1,0),lease_id=null,lease_until=null where id=j.id;
  update public.supplier_agents set paused=true,phase='needs_auth',last_error_code='needs_auth',last_seen_at=now() where id=a.id;
 elsif a.auto_sync and p_outcome='inconclusive' and code<>'account_mismatch' then
  update public.supplier_sync_jobs set status='inconclusive',completed_at=clock_timestamp(),error_code=code where id=j.id;
  update public.supplier_agents set phase='browser_open',last_error_code=code,last_seen_at=now() where id=a.id;
  if (select count(*)=8 and bool_and(r.status='inconclusive') from (select status from public.supplier_sync_jobs
   where agent_id=a.id and completed_at is not null and status in ('success','inconclusive') order by completed_at desc limit 8) r) then
   update public.supplier_sync_jobs set status='cancelled',completed_at=clock_timestamp(),error_code='round_stopped' where agent_id=a.id and status='pending';
  end if;
 elsif p_outcome='found' then$new$);

-- A previsão informada pela ZEISS preenche "Chegada prevista" ao meio-dia, como na digitação manual.
-- Só grava quando está vazia ou quando a ZEISS muda a data: um ajuste da equipe não é desfeito a cada consulta.
create or replace function public.apply_zeiss_forecast() returns trigger
language plpgsql security definer set search_path=public as $$
declare v_raw text:=new.data->>'expected_delivery_raw'; v_previous text; v_at timestamptz;
begin
 if v_raw is null or v_raw !~ '^\d{2}/\d{2}/\d{4}$' then return new; end if;
 if exists(select 1 from public.supplier_order_snapshots s where s.order_id=new.order_id and s.collected_at>new.collected_at) then return new; end if;
 select s.data->>'expected_delivery_raw' into v_previous from public.supplier_order_snapshots s
  where s.order_id=new.order_id and s.provider='zeiss' and s.id<>new.id order by s.collected_at desc limit 1;
 begin
  v_at:=(to_date(v_raw,'DD/MM/YYYY')+time '12:00') at time zone 'America/Sao_Paulo';
  update public.service_orders o set lens_expected_at=v_at where o.id=new.order_id and o.status='aguardando_lentes' and o.lens_arrived_at is null
   and o.lens_expected_at is distinct from v_at and (o.lens_expected_at is null or v_previous is distinct from v_raw);
 exception when others then raise warning 'Previsão ZEISS não aplicada: %',sqlerrm;
 end;
 return new;
end;$$;
revoke all on function public.apply_zeiss_forecast() from public,anon,authenticated;
drop trigger if exists supplier_zeiss_forecast on public.supplier_order_snapshots;
create trigger supplier_zeiss_forecast after insert on public.supplier_order_snapshots
 for each row when (new.provider='zeiss') execute function public.apply_zeiss_forecast();
commit;
