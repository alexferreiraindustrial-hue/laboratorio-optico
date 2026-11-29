-- New queue/device tables only. No backfill or movement of existing services.
begin isolation level repeatable read;
set local lock_timeout='5s';
create temporary table labgold_supplier_os_guard on commit drop as
 select count(*) n,md5(coalesce(string_agg(md5(to_jsonb(o)::text),'' order by id),'')) fingerprint from public.service_orders o;
create table if not exists public.supplier_agents(
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 80),
 provider text not null default 'essilor-grown' check(provider='essilor-grown'),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 store_id uuid not null references public.stores(id), account_label text not null check(length(account_label) between 1 and 200),
 active boolean not null default true, paused boolean not null default true,
 phase text not null default 'awaiting_pairing', last_error_code text,
 last_seen_at timestamptz, blocked_until timestamptz,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create unique index if not exists supplier_agent_store_active on public.supplier_agents(provider,store_id) where active;
create table if not exists public.supplier_sync_batches(
 id uuid primary key default gen_random_uuid(),agent_id uuid not null references public.supplier_agents(id),
 requested_by uuid not null references auth.users(id),created_at timestamptz not null default now()
);
create table if not exists public.supplier_sync_jobs(
 id uuid primary key default gen_random_uuid(), batch_id uuid not null references public.supplier_sync_batches(id),
 agent_id uuid not null references public.supplier_agents(id),order_id uuid not null references public.service_orders(id) on delete restrict,
 provider text not null default 'essilor-grown' check(provider='essilor-grown'), query_ref text not null check(query_ref ~ '^[0-9]{1,20}$'),
 status text not null default 'pending' check(status in ('pending','running','success','inconclusive','failed','skipped','cancelled')),
 attempts integer not null default 0 check(attempts between 0 and 2), lease_id uuid,lease_until timestamptz,
 requested_by uuid not null references auth.users(id),created_at timestamptz not null default now(),started_at timestamptz,completed_at timestamptz,
 error_code text,snapshot_id uuid references public.supplier_order_snapshots(id)
);
create unique index if not exists supplier_job_active_order on public.supplier_sync_jobs(provider,order_id) where status in ('pending','running');
create index if not exists supplier_jobs_queue on public.supplier_sync_jobs(agent_id,status,created_at);
create table if not exists public.supplier_sync_limits(provider text primary key,next_lookup_at timestamptz not null default now(),blocked_until timestamptz);
insert into public.supplier_sync_limits(provider) values('essilor-grown') on conflict do nothing;
alter table public.supplier_agents enable row level security;
alter table public.supplier_sync_batches enable row level security;
alter table public.supplier_sync_jobs enable row level security;
alter table public.supplier_sync_limits enable row level security;
drop policy if exists supplier_agents_read on public.supplier_agents;
create policy supplier_agents_read on public.supplier_agents for select to authenticated using(public.current_app_role() is not null);
drop policy if exists supplier_batches_read on public.supplier_sync_batches;
create policy supplier_batches_read on public.supplier_sync_batches for select to authenticated using(public.current_app_role() is not null);
drop policy if exists supplier_jobs_read on public.supplier_sync_jobs;
create policy supplier_jobs_read on public.supplier_sync_jobs for select to authenticated using(public.current_app_role() is not null);
revoke all on public.supplier_agents,public.supplier_sync_batches,public.supplier_sync_jobs,public.supplier_sync_limits from public,anon,authenticated;
grant select(id,name,provider,store_id,account_label,active,paused,phase,last_error_code,last_seen_at,blocked_until,created_at) on public.supplier_agents to authenticated;
grant select on public.supplier_sync_batches,public.supplier_sync_jobs to authenticated;

create or replace function public.supplier_account_key(p_value text) returns text language sql immutable as $$
 select regexp_replace(translate(lower(coalesce(p_value,'')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]','','g')
$$;
create or replace function public.supplier_order_reference(p_number text,p_external text,p_ref text) returns text language sql immutable as $$
 select case when nullif(trim(coalesce(nullif(trim(p_external),''),p_number,'')),'') is null or trim(coalesce(nullif(p_external,''),p_number,'')) ~* '^OS-[0-9]{4}-[0-9]+$' then null
 else regexp_replace(trim(coalesce(nullif(trim(p_ref),''),nullif(trim(p_external),''),p_number,'')),'\.$','') end
$$;
create or replace function public.supplier_order_eligible(p_id uuid,p_store uuid,p_ref text default null) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.service_orders o left join public.laboratories l on l.id=o.laboratory_id
 where o.id=p_id and o.store_id=p_store and o.status='aguardando_lentes' and o.lens_arrived_at is null
 and exists(select 1 from public.stores where id=p_store and active)
 and to_jsonb(o)->>'audit_off_at' is null
 and (o.laboratory_id is null or l.code='LAB_A_DEFINIR' or l.code ilike '%essilor%' or l.name ilike '%essilor%' or public.supplier_account_key(coalesce(l.code,'')||coalesce(l.name,'')) like '%grownoptical%')
 and public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref) ~ '^[0-9]{1,20}$'
 and (p_ref is null or public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref)=p_ref))
$$;

create or replace function public.register_supplier_agent(p_name text,p_store_id uuid,p_account text,p_hash text) returns uuid
language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor') then raise exception 'Somente gestor pode vincular um robô.'; end if;
 if nullif(trim(p_name),'') is null or length(p_name)>80 or nullif(trim(p_account),'') is null or length(p_account)>200 or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Confira nome, conta e impressão digital do robô.'; end if;
 if not exists(select 1 from public.stores where id=p_store_id and active) then raise exception 'Selecione uma loja ativa.'; end if;
 insert into public.supplier_agents(name,store_id,account_label,token_hash,created_by) values(trim(p_name),p_store_id,trim(p_account),p_hash,auth.uid()) returning id into v_id;
 return v_id;
end;$$;
create or replace function public.revoke_supplier_agent(p_agent_id uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor') then raise exception 'Somente gestor pode desvincular o robô.'; end if;
 update public.supplier_agents set active=false,paused=true,phase='revoked' where id=p_agent_id;
 if not found then raise exception 'Robô não encontrado.'; end if;
 update public.supplier_sync_jobs set status='cancelled',completed_at=now(),error_code='agent_revoked' where agent_id=p_agent_id and status in ('pending','running');
end;$$;
create or replace function public.set_supplier_agent_paused(p_agent_id uuid,p_paused boolean) returns void
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor') then raise exception 'Somente gestor pode liberar ou pausar o robô.'; end if;
 if p_paused is null then raise exception 'Informe a ação.'; end if;
 if not p_paused and exists(select 1 from public.supplier_agents a join public.supplier_sync_limits l on l.provider=a.provider where a.id=p_agent_id and (a.blocked_until>now() or l.blocked_until>now())) then raise exception 'Aguarde o intervalo informado pelo fornecedor antes de retomar.'; end if;
 update public.supplier_agents set paused=p_paused,phase=case when p_paused then 'paused' else 'browser_open' end,last_error_code=null where id=p_agent_id and active;
 if not found then raise exception 'Robô não encontrado.'; end if;
end;$$;

create or replace function public.enqueue_supplier_sync(p_agent_id uuid,p_order_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; b uuid; o record; n integer:=0;
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor','montador') then raise exception 'Sem permissão para sincronizar.'; end if;
 select * into a from public.supplier_agents where id=p_agent_id and active for update;
 if not found then raise exception 'Vincule o robô da loja primeiro.'; end if;
 insert into public.supplier_sync_batches(agent_id,requested_by) values(a.id,auth.uid()) returning id into b;
 for o in select s.id,public.supplier_order_reference(s.number,s.external_order_id,s.lens_supplier_ref) ref
 from public.service_orders s where public.supplier_order_eligible(s.id,a.store_id) and (p_order_id is null or s.id=p_order_id)
 and not exists(select 1 from public.supplier_order_snapshots h where h.order_id=s.id and h.provider=a.provider and h.collected_at>now()-(case when p_order_id is null then interval '30 minutes' else interval '5 seconds' end))
 and not exists(select 1 from public.supplier_sync_jobs j where j.order_id=s.id and j.provider=a.provider and j.created_at>now()-(case when p_order_id is null then interval '30 minutes' else interval '5 seconds' end) and j.status<>'cancelled')
 order by s.due_at nulls last,s.created_at limit 100 loop
  insert into public.supplier_sync_jobs(batch_id,agent_id,order_id,query_ref,requested_by) values(b,a.id,o.id,o.ref,auth.uid()) on conflict do nothing;
  if found then n:=n+1; end if;
 end loop;
 return jsonb_build_object('batch_id',b,'queued',n,'paused',a.paused);
end;$$;

create or replace function public.supplier_agent_auth(p_token text) returns public.supplier_agents
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Agente inválido.'; end if;
 select * into a from public.supplier_agents where token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and active;
 if not found then raise exception 'Agente inválido.'; end if;
 if not exists(select 1 from public.profiles where id=a.created_by and active and role in ('admin','gestor')) then raise exception 'Agente inválido.'; end if;
 return a;
end;$$;
create or replace function public.supplier_agent_heartbeat(p_token text,p_phase text,p_job_id uuid default null,p_lease_id uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents;
begin
 a:=public.supplier_agent_auth(p_token);
 if p_phase not in ('browser_open','needs_auth','needs_review','rate_limited','paused','working') then raise exception 'Estado inválido.'; end if;
 update public.supplier_agents set last_seen_at=now(),phase=p_phase,paused=paused or p_phase in ('needs_auth','needs_review','rate_limited') where id=a.id;
 if p_job_id is not null then update public.supplier_sync_jobs set lease_until=now()+interval '2 minutes' where id=p_job_id and agent_id=a.id and lease_id=p_lease_id and status='running'; end if;
 return jsonb_build_object('ok',true,'paused',a.paused);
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
  if not public.supplier_order_eligible(j.order_id,a.store_id,j.query_ref) or not exists(select 1 from public.profiles where id=j.requested_by and active and role in ('admin','gestor','montador')) then
   update public.supplier_sync_jobs set status='skipped',completed_at=now(),error_code='order_changed' where id=j.id;
  else exit; end if;
 end loop;
 update public.supplier_sync_jobs set status='running',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes',started_at=coalesce(started_at,now()) where id=j.id returning * into j;
 update public.supplier_sync_limits set next_lookup_at=now()+interval '5 seconds' where provider=a.provider;
 update public.supplier_agents set phase='working' where id=a.id;
 return jsonb_build_object('job',jsonb_build_object('id',j.id,'order_id',j.order_id,'query_ref',j.query_ref,'lease_id',j.lease_id,'account',a.account_label),'wait_seconds',5,'paused',false);
end;$$;
create or replace function public.supplier_job_context(p_token text,p_job_id uuid,p_lease_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; j public.supplier_sync_jobs;
begin
 a:=public.supplier_agent_auth(p_token);
 select * into j from public.supplier_sync_jobs where id=p_job_id and agent_id=a.id and lease_id=p_lease_id and status in ('running','success','inconclusive','failed','skipped');
 if not found then raise exception 'Consulta expirada ou inválida.'; end if;
 return jsonb_build_object('order_id',j.order_id,'query_ref',j.query_ref,'account',a.account_label,'completed',j.status<>'running');
end;$$;

-- The core below is private. Both authenticated manual imports and leased jobs
-- call the same strict validator and preserve all service_orders columns.
create or replace function public.receive_supplier_snapshot_core(p_order_id uuid,p_data jsonb,p_received_by uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare o public.service_orders; lab public.laboratories; v_id uuid; v_collected timestamptz; v_existing jsonb; v_ref text;
begin
  if p_received_by is null or not exists(select 1 from public.profiles where id=p_received_by and active and role in ('admin','gestor','montador')) then raise exception 'Sem permissão para receber dados do fornecedor.'; end if;
  perform public.assert_supplier_snapshot(p_data);
  if p_data->>'provider' is distinct from 'essilor-grown' then raise exception 'Fornecedor não habilitado.'; end if;
  select * into o from public.service_orders where id=p_order_id for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  select * into lab from public.laboratories where id=o.laboratory_id;
  if o.laboratory_id is not null and coalesce(lab.code,'')<>'LAB_A_DEFINIR'
    and coalesce(lab.code,'') not ilike '%essilor%' and coalesce(lab.name,'') not ilike '%essilor%'
    and regexp_replace(lower(coalesce(lab.code,'')||coalesce(lab.name,'')),'[^a-z0-9]','','g') not like '%grownoptical%' then raise exception 'Esta OS pertence a outro laboratório. O cadastro foi preservado.'; end if;
  v_ref:=regexp_replace(trim(coalesce(o.lens_supplier_ref,'')),'\.$','');
  if v_ref<>'' and v_ref is distinct from p_data->>'query_ref' then raise exception 'Ordem de compra diferente da informada na OS.'; end if;
  if exists(select 1 from public.supplier_order_snapshots s where s.order_id=p_order_id and s.provider=p_data->>'provider'
    and (s.query_ref is distinct from p_data->>'query_ref' or regexp_replace(lower(s.account),'[^a-z0-9]','','g') is distinct from regexp_replace(lower(p_data->>'account'),'[^a-z0-9]','','g'))) then
    raise exception 'Já existe outro vínculo externo nesta OS. Confira o pedido antes de alterar o vínculo.';
  end if;
  v_collected:=(p_data->>'collected_at')::timestamptz;
  if v_collected>now()+interval '5 minutes' then raise exception 'Coleta com data futura.'; end if;
  insert into public.supplier_order_snapshots(order_id,provider,query_ref,account,collected_at,received_by,data)
    values(p_order_id,p_data->>'provider',p_data->>'query_ref',p_data->>'account',v_collected,p_received_by,p_data)
    on conflict(order_id,provider,collected_at) do nothing returning id into v_id;
  if v_id is null then
    select id,data into v_id,v_existing from public.supplier_order_snapshots where order_id=p_order_id and provider=p_data->>'provider' and collected_at=v_collected;
    if v_existing is distinct from p_data then raise exception 'Coleta duplicada com conteúdo divergente.'; end if;
  end if;
  return v_id;
end;
$$;
create or replace function public.receive_supplier_snapshot(p_order_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor','montador') then raise exception 'Sem permissão para receber dados do fornecedor.'; end if;
 return public.receive_supplier_snapshot_core(p_order_id,p_data,auth.uid());
end;$$;
revoke all on function public.receive_supplier_snapshot_core(uuid,jsonb,uuid) from public,anon,authenticated;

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
  if not public.supplier_order_eligible(j.order_id,a.store_id,j.query_ref) or not exists(select 1 from public.profiles where id=j.requested_by and active and role in ('admin','gestor','montador')) then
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

revoke all on function public.supplier_account_key(text),public.supplier_order_reference(text,text,text),public.supplier_order_eligible(uuid,uuid,text),public.supplier_agent_auth(text) from public,anon,authenticated;
revoke all on function public.register_supplier_agent(text,uuid,text,text),public.set_supplier_agent_paused(uuid,boolean),public.revoke_supplier_agent(uuid),public.enqueue_supplier_sync(uuid,uuid) from public,anon;
grant execute on function public.register_supplier_agent(text,uuid,text,text),public.set_supplier_agent_paused(uuid,boolean),public.revoke_supplier_agent(uuid),public.enqueue_supplier_sync(uuid,uuid) to authenticated;
revoke all on function public.supplier_agent_heartbeat(text,text,uuid,uuid),public.claim_supplier_job(text),public.supplier_job_context(text,uuid,uuid),public.finish_supplier_job(text,uuid,uuid,text,jsonb,integer,text) from public;
grant execute on function public.supplier_agent_heartbeat(text,text,uuid,uuid),public.claim_supplier_job(text),public.supplier_job_context(text,uuid,uuid),public.finish_supplier_job(text,uuid,uuid,text,jsonb,integer,text) to anon,authenticated;
do $$
declare original record; current_rows record;
begin
 select * into original from labgold_supplier_os_guard;
 select count(*) n,md5(coalesce(string_agg(md5(to_jsonb(o)::text),'' order by id),'')) fingerprint into current_rows from public.service_orders o;
 if original.n<>current_rows.n or original.fingerprint<>current_rows.fingerprint then raise exception 'Migração interrompida: os serviços devem permanecer inalterados.'; end if;
end;$$;
commit;
