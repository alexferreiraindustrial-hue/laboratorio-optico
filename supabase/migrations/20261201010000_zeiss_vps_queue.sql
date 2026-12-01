begin;
set local lock_timeout='5s';

alter table public.supplier_agents drop constraint supplier_agents_provider_check,
 add constraint supplier_agents_provider_check check(provider in ('essilor-grown','zeiss'));
alter table public.supplier_sync_jobs drop constraint supplier_sync_jobs_provider_check,
 drop constraint supplier_sync_jobs_query_ref_check,
 add constraint supplier_sync_jobs_provider_check check(provider in ('essilor-grown','zeiss')),
 add constraint supplier_sync_jobs_query_ref_check check(
  (provider='essilor-grown' and query_ref ~ '^[0-9]{1,20}$') or
  (provider='zeiss' and query_ref ~ '^[A-Z0-9-]{1,40}$'));
insert into public.supplier_sync_limits(provider) values('zeiss') on conflict do nothing;

create function public.supplier_provider_order_eligible(p_id uuid,p_store uuid,p_provider text,p_ref text default null)
returns boolean language sql stable security definer set search_path=public as $$
 select case p_provider when 'essilor-grown' then public.supplier_order_eligible(p_id,p_store,p_ref)
 when 'zeiss' then exists(
  select 1 from public.service_orders o join public.laboratories l on l.id=o.laboratory_id
  join public.stores s on s.id=o.store_id and s.active
  where o.id=p_id and o.store_id=p_store and to_jsonb(o)->>'audit_off_at' is null
  and lower(coalesce(l.code,'')||' '||coalesce(l.name,'')) like '%zeiss%'
  and upper(public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref)) ~ '^[A-Z0-9-]{1,40}$'
  and (p_ref is null or upper(public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref))=p_ref))
 else false end
$$;
revoke all on function public.supplier_provider_order_eligible(uuid,uuid,text,text) from public,anon,authenticated;


create or replace function public.register_zeiss_supplier_agent(p_name text,p_store_id uuid,p_account text,p_hash text) returns uuid
language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor') then raise exception 'Somente gestor pode vincular um robô.'; end if;
 if nullif(trim(p_name),'') is null or length(p_name)>80 or p_account is null or upper(trim(p_account)) !~ '^CN[0-9]{1,20}$' or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Confira nome, conta e impressão digital do robô.'; end if;
 if not exists(select 1 from public.stores where id=p_store_id and active) then raise exception 'Selecione uma loja ativa.'; end if;
 insert into public.supplier_agents(name,store_id,account_label,token_hash,created_by,provider) values(trim(p_name),p_store_id,upper(trim(p_account)),p_hash,auth.uid(),'zeiss') returning id into v_id;
 return v_id;
end;$$;

revoke all on function public.register_zeiss_supplier_agent(text,uuid,text,text) from public,anon;
grant execute on function public.register_zeiss_supplier_agent(text,uuid,text,text) to authenticated;

create or replace function public.enqueue_supplier_sync(p_agent_id uuid,p_order_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; b uuid; o record; n integer:=0;
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor','montador') then raise exception 'Sem permissão para sincronizar.'; end if;
 select * into a from public.supplier_agents where id=p_agent_id and active for update;
 if not found then raise exception 'Vincule o robô da loja primeiro.'; end if;
 if a.provider='zeiss' and p_order_id is null then raise exception 'Selecione uma OS para consultar na ZEISS.'; end if;
 insert into public.supplier_sync_batches(agent_id,requested_by) values(a.id,auth.uid()) returning id into b;
 for o in select s.id,case when a.provider='zeiss' then upper(public.supplier_order_reference(s.number,s.external_order_id,s.lens_supplier_ref)) else public.supplier_order_reference(s.number,s.external_order_id,s.lens_supplier_ref) end ref
 from public.service_orders s where public.supplier_provider_order_eligible(s.id,a.store_id,a.provider) and (p_order_id is null or s.id=p_order_id)
 and not exists(select 1 from public.supplier_order_snapshots h where h.order_id=s.id and h.provider=a.provider and h.collected_at>now()-(case when p_order_id is null then interval '30 minutes' else interval '5 seconds' end))
 and not exists(select 1 from public.supplier_sync_jobs j where j.order_id=s.id and j.provider=a.provider and j.created_at>now()-(case when p_order_id is null then interval '30 minutes' else interval '5 seconds' end) and j.status<>'cancelled')
 order by s.due_at nulls last,s.created_at limit 100 loop
  insert into public.supplier_sync_jobs(batch_id,agent_id,order_id,provider,query_ref,requested_by) values(b,a.id,o.id,a.provider,o.ref,auth.uid()) on conflict do nothing;
  if found then n:=n+1; end if;
 end loop;
 return jsonb_build_object('batch_id',b,'queued',n,'paused',a.paused);
end;$$;

create or replace function public.claim_supplier_job(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; l public.supplier_sync_limits; j public.supplier_sync_jobs;
begin
 a:=public.supplier_agent_auth(p_token);
 update public.supplier_agents set last_seen_at=now() where id=a.id;
 select * into a from public.supplier_agents where id=a.id for update;
 select * into l from public.supplier_sync_limits where provider=a.provider for update;
 if a.paused or a.blocked_until>now() or l.blocked_until>now() then return jsonb_build_object('job',null,'wait_seconds',30,'paused',true); end if;
 if l.next_lookup_at>now() or exists(select 1 from public.supplier_sync_jobs where provider=a.provider and status='running' and lease_until>now()) then return jsonb_build_object('job',null,'wait_seconds',5,'paused',false); end if;
 update public.supplier_sync_jobs set status='failed',completed_at=now(),error_code='lease_expired' where agent_id=a.id and status='running' and lease_until<=now() and attempts>=2;
 update public.supplier_sync_jobs set status='pending',lease_id=null,lease_until=null where agent_id=a.id and status='running' and lease_until<=now() and attempts<2;
 loop
  select * into j from public.supplier_sync_jobs where agent_id=a.id and status='pending' order by created_at,id for update skip locked limit 1;
  if not found then return jsonb_build_object('job',null,'wait_seconds',30,'paused',false); end if;
  if not public.supplier_provider_order_eligible(j.order_id,a.store_id,a.provider,j.query_ref) or not exists(select 1 from public.profiles where id=j.requested_by and active and role in ('admin','gestor','montador')) then
   update public.supplier_sync_jobs set status='skipped',completed_at=now(),error_code='order_changed' where id=j.id;
  else exit; end if;
 end loop;
 update public.supplier_sync_jobs set status='running',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes',started_at=coalesce(started_at,now()) where id=j.id returning * into j;
 update public.supplier_sync_limits set next_lookup_at=now()+interval '5 seconds' where provider=a.provider;
 update public.supplier_agents set phase='working' where id=a.id;
 return jsonb_build_object('job',jsonb_build_object('id',j.id,'order_id',j.order_id,'query_ref',j.query_ref,'lease_id',j.lease_id,'account',a.account_label,'provider',a.provider),'wait_seconds',5,'paused',false);
end;$$;

create or replace function public.supplier_job_context(p_token text,p_job_id uuid,p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; j public.supplier_sync_jobs;
begin
 a:=public.supplier_agent_auth(p_token);
 select * into j from public.supplier_sync_jobs where id=p_job_id and agent_id=a.id and lease_id=p_lease_id and status in ('running','success','inconclusive','failed','skipped');
 if not found then raise exception 'Consulta expirada ou inválida.'; end if;
 return jsonb_build_object('order_id',j.order_id,'query_ref',j.query_ref,'account',a.account_label,'provider',a.provider,'completed',j.status<>'running');
end;$$;

create or replace function public.finish_supplier_job(p_token text,p_job_id uuid,p_lease_id uuid,p_outcome text,p_data jsonb default null,p_retry_after integer default null,p_error_code text default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; j public.supplier_sync_jobs; sid uuid; code text; blocked timestamptz;
begin
 a:=public.supplier_agent_auth(p_token);
 perform 1 from public.supplier_agents where id=a.id for update;
 perform 1 from public.supplier_sync_limits where provider=a.provider for update;
 select * into j from public.supplier_sync_jobs where id=p_job_id and agent_id=a.id and lease_id=p_lease_id for update;
 if not found then raise exception 'Consulta expirada ou inválida.'; end if;
 if j.status in ('success','inconclusive','failed','skipped') then return jsonb_build_object('ok',true,'snapshot_id',j.snapshot_id); end if;
 if j.status<>'running' then raise exception 'Consulta inválida.'; end if;
 if p_outcome not in ('found','inconclusive','needs_auth','rate_limited') then raise exception 'Resultado inválido.'; end if;
 code:=case when p_error_code in ('unsafe_payload','order_changed','account_mismatch','navigation_unconfirmed','rate_limited','needs_auth') then p_error_code else 'navigation_unconfirmed' end;
 if p_outcome='found' then
  if p_data->>'provider' is distinct from a.provider then raise exception 'Fornecedor da consulta divergente.'; end if;
  if not public.supplier_provider_order_eligible(j.order_id,a.store_id,a.provider,j.query_ref) or not exists(select 1 from public.profiles where id=j.requested_by and active and role in ('admin','gestor','montador')) then
   update public.supplier_sync_jobs set status='skipped',completed_at=now(),error_code='order_changed' where id=j.id;
  else
   if p_data->>'query_ref' is distinct from j.query_ref or public.supplier_account_key(p_data->>'account')<>public.supplier_account_key(a.account_label) then raise exception 'Identificação externa divergente.'; end if;
   sid:=public.receive_supplier_snapshot_core(j.order_id,p_data,j.requested_by);
   update public.supplier_sync_jobs set status='success',completed_at=now(),snapshot_id=sid,error_code=null where id=j.id;
  end if;
  update public.supplier_agents set phase='browser_open',last_error_code=null,last_seen_at=now() where id=a.id;
 else
  update public.supplier_sync_jobs set status='inconclusive',completed_at=now(),error_code=case when p_outcome='needs_auth' then 'needs_auth' when p_outcome='rate_limited' then 'rate_limited' else code end where id=j.id;
  blocked:=case when p_outcome='rate_limited' then now()+make_interval(secs=>greatest(60,least(coalesce(p_retry_after,900),2147483647))) else null end;
  update public.supplier_agents set paused=true,phase=case when p_outcome='inconclusive' then 'needs_review' else p_outcome end,last_error_code=case when p_outcome='inconclusive' then code else p_outcome end,last_seen_at=now(),blocked_until=case when blocked is null then blocked_until else greatest(blocked_until,blocked) end where id=a.id;
  if blocked is not null then update public.supplier_sync_limits set blocked_until=greatest(blocked_until,blocked) where provider=a.provider; end if;
 end if;
 update public.supplier_sync_limits set next_lookup_at=greatest(next_lookup_at,clock_timestamp()+interval '5 seconds') where provider=a.provider;
 return jsonb_build_object('ok',true,'snapshot_id',sid);
end;$$;

commit;
