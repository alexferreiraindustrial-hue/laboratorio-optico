-- Cópia das funções de aniversariantes como estavam no banco em 28/12/2026 (feitas direto no painel). Só para os testes.
create table birthday_people(code text primary key,name text not null,month int not null,day int not null,phone text not null default '',updated_at timestamptz not null default now());
create table birthday_contacts(code text not null,occasion date not null,seller_id uuid not null references sellers(id),sent_at timestamptz,handling uuid references sellers(id),handled_at timestamptz,primary key(code,occasion));
create table birthday_pauses(seller_id uuid primary key references sellers(id) on delete cascade,resume_on date,paused_at timestamptz not null default now());
create table birthday_roster(seller_id uuid primary key references sellers(id),marketing boolean not null default false);
CREATE OR REPLACE FUNCTION public.birthday_allocate() RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $function$
declare start_day date:=date_trunc('week',public.outreach_today()::timestamp)::date; pool uuid[]; chosen uuid; item record;
begin
 perform pg_advisory_xact_lock(905121);
 select array_agg(s.id order by lower(s.name)) into pool from public.birthday_roster r join public.sellers s on s.id=r.seller_id and s.active join public.seller_stores ss on ss.seller_id=s.id and ss.store_id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3' where not r.marketing and not exists(select 1 from public.birthday_pauses p where p.seller_id=s.id and (p.resume_on is null or p.resume_on>public.outreach_today()));
 delete from public.birthday_contacts c where c.occasion between start_day and start_day+13 and c.sent_at is null and (not (c.seller_id=any(coalesce(pool,'{}'::uuid[]))) or not exists(select 1 from public.birthday_people b where b.code=c.code and b.month=extract(month from c.occasion) and b.day=extract(day from c.occasion) and b.phone<>'' and not exists(select 1 from public.outreach_events e where e.contact_key=public.outreach_key(b.phone) and e.status='naoquer')));
 if pool is null then return; end if;
 for item in select b.code,dt, start_day+7*(i/7) as wk from generate_series(0,13) i cross join lateral (select start_day+i dt) d join public.birthday_people b on b.month=extract(month from dt) and b.day=extract(day from dt) where b.phone<>'' and not exists(select 1 from public.outreach_events e where e.contact_key=public.outreach_key(b.phone) and e.status='naoquer') and not exists(select 1 from public.birthday_contacts c where c.code=b.code and c.occasion=dt) order by dt,b.code loop
  select v into chosen from unnest(pool) v left join public.birthday_contacts c on c.seller_id=v and c.occasion between item.wk and item.wk+6 group by v order by count(c.code),count(c.code) filter(where c.occasion=item.dt),array_position(pool,v) limit 1;
  insert into public.birthday_contacts(code,occasion,seller_id) values(item.code,item.dt,chosen) on conflict do nothing;
 end loop;
end $function$;
CREATE OR REPLACE FUNCTION public.birthday_board(p_mode text, p_token text, p_ip text, p_action text DEFAULT 'read'::text, p_code text DEFAULT ''::text, p_date date DEFAULT NULL::date, p_rows jsonb DEFAULT NULL::jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare marketing_user boolean:=false; sid uuid; today date:=public.outreach_today(); monday date:=today-(extract(isodow from today)::int-1); m int; n int; who text; result jsonb; target public.birthday_people;
begin
 if p_mode='seller' then
  sid:=public.outreach_seller(p_token,p_ip);
  if not exists(select 1 from public.seller_stores ss join public.stores t on t.id=ss.store_id and t.active where ss.seller_id=sid and t.id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3') then raise exception 'Sem acesso'; end if;
  select r.marketing into marketing_user from public.birthday_roster r where r.seller_id=sid;
  if not found then return jsonb_build_object('paused',true,'today',today,'rows','[]'::jsonb); end if;
  select name into who from public.sellers where id=sid and active;
  if who is null then raise exception 'Sem acesso'; end if;
 elsif p_mode='manager' then
  if not exists(select 1 from public.manager_sessions s join public.manager_access a on a.id=s.manager_id and a.active where a.id='21013689-873a-4078-9c60-267d793f9c45' and s.token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and s.expires_at>now()) then raise exception 'Sem acesso'; end if;
 elsif p_mode='admin' then
  if auth.uid() is null or public.current_app_role()::text is distinct from 'admin' then raise exception 'Sem acesso'; end if;
 else raise exception 'Sem acesso'; end if;
 perform pg_advisory_xact_lock(905121);
 if sid is not null and exists(select 1 from public.birthday_pauses bp where bp.seller_id=sid and (bp.resume_on is null or bp.resume_on>today)) then
  if p_action is distinct from 'read' then raise exception 'Participação pausada'; end if;
  return jsonb_build_object('paused',true,'today',today,'seller',who,'months',null,'calendar','[]'::jsonb,'rows','[]'::jsonb);
 end if;
 if p_action in ('pause','resume') then
  if sid is not null or not exists(select 1 from public.birthday_roster where seller_id=p_code::uuid) or not exists(select 1 from public.sellers s join public.seller_stores ss on ss.seller_id=s.id where ss.store_id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3' and s.active and s.id=p_code::uuid) then raise exception 'Sem acesso'; end if;
  if p_action='pause' then
   if p_date is not null and p_date<=today then raise exception 'Data de retorno inválida'; end if;
   insert into public.birthday_pauses(seller_id,resume_on) values(p_code::uuid,p_date) on conflict(seller_id) do update set resume_on=excluded.resume_on,paused_at=now();
   delete from public.birthday_contacts where seller_id=p_code::uuid and sent_at is null and occasion>=monday;
  else delete from public.birthday_pauses where seller_id=p_code::uuid; end if;
 elsif p_action='import' then
  if sid is not null or coalesce(jsonb_array_length(p_rows),0) not between 1 and 3000 then raise exception 'Lista inválida'; end if;
  m:=(p_rows->0->>'month')::int;
  if exists(select 1 from jsonb_array_elements(p_rows) e where (e->>'month')::int is distinct from m) then raise exception 'Mês inválido'; end if;
  delete from public.birthday_people b where b.month=m and not exists(select 1 from jsonb_array_elements(p_rows) x where x->>'code'=b.code);
  insert into public.birthday_people(code,name,month,day,phone) select code,name,month,day,phone from jsonb_to_recordset(p_rows) as x(code text,name text,month int,day int,phone text) on conflict(code) do update set name=excluded.name,month=excluded.month,day=excluded.day,phone=excluded.phone,updated_at=now();
 elsif p_action in ('take','release','sent') then
  if sid is null or p_date is null or p_date not between monday and monday+13 then raise exception 'Sem acesso'; end if;
  select * into target from public.birthday_people where code=p_code and day=extract(day from p_date) and month=extract(month from p_date) for update;
  if not found then raise exception 'Cadastro alterado'; end if;
  if target.phone='' or exists(select 1 from public.outreach_events where contact_key=public.outreach_key(target.phone) and status='naoquer') then raise exception 'Contato indisponível'; end if;
  update public.birthday_contacts set handling=case when p_action='release' then null else sid end,handled_at=case when p_action='release' then null else now() end,sent_at=case when p_action='sent' then now() end where code=p_code and occasion=p_date and sent_at is null and (seller_id=sid or marketing_user) and (handling=sid or (p_action='take' and (handling is null or handled_at<now()-interval '30 minutes')));
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Lista alterada'; end if;
 elsif p_action is distinct from 'read' then raise exception 'Ação inválida'; end if;
 perform public.birthday_allocate();
 select coalesce(jsonb_agg(jsonb_build_object('code',b.code,'name',b.name,'date',d.dt,'owner',s.name,'handler',h.name,'mine',coalesce(h.id=sid,false),'sent',c.sent_at,
 'available',ok.allowed,'phone',case when h.id=sid and ok.allowed and c.sent_at is null then b.phone end)
 order by d.dt,b.name),'[]'::jsonb) into result
 from (select monday+i dt from generate_series(0,13) i) d
 join public.birthday_people b on b.month=extract(month from d.dt) and b.day=extract(day from d.dt)
 left join public.birthday_contacts c on c.code=b.code and c.occasion=d.dt
 left join public.sellers s on s.id=c.seller_id
 left join public.sellers h on h.id=c.handling and (c.sent_at is not null or c.handled_at>=now()-interval '30 minutes')
 cross join lateral (select case when b.phone='' then false else not exists(select 1 from public.outreach_events e where e.contact_key=public.outreach_key(b.phone) and e.status='naoquer') end allowed) ok
 where sid is null or marketing_user or c.seller_id=sid;
 return jsonb_build_object('today',today,'seller',who,'rows',result,'team',case when sid is null then (
 select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'paused',bp.seller_id is not null,'resume',bp.resume_on,
 'pending',(select count(*) from public.birthday_contacts c where c.seller_id=s.id and c.sent_at is null and c.occasion>=monday)) order by s.name)
 from public.sellers s join public.seller_stores ss on ss.seller_id=s.id
 left join public.birthday_pauses bp on bp.seller_id=s.id and (bp.resume_on is null or bp.resume_on>today)
 where s.active and s.id in(select seller_id from public.birthday_roster) and ss.store_id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3'
 ) end,'calendar',(select coalesce(jsonb_agg(t order by t.month,t.day),'[]'::jsonb) from (
 select b.month,b.day,count(*) as total,case when sid is null then jsonb_agg(jsonb_build_object('name',b.name,'code',b.code,'mobile',b.phone<>'') order by b.name,b.code) else null end as people
 from public.birthday_people b group by b.month,b.day
 )t),'months',(select jsonb_agg(x order by x.month) from (select month,count(*) total,max(updated_at) stamp from public.birthday_people group by month)x));
end;$function$;
CREATE OR REPLACE FUNCTION public.birthday_metrics(p_from date) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
with bounds as (select outreach_today() as today,date_trunc('week',outreach_today()::timestamp)::date as monday), people as (select s.id,s.name, count(c.code) filter(where c.sent_at is not null) as sent, count(c.code) filter(where c.sent_at is null and c.occasion between monday and monday+13) as pending, max(c.sent_at) as last_sent from birthday_roster r join sellers s on s.id=r.seller_id cross join bounds left join birthday_contacts c on (case when c.sent_at is null then c.seller_id else coalesce(c.handling,c.seller_id) end)=s.id and ((c.sent_at is null and c.occasion between monday and monday+13) or (c.sent_at at time zone 'America/Sao_Paulo')::date between least(today,greatest(coalesce(p_from,date_trunc('month',today)::date),today-400)) and today) group by s.id,s.name)
select coalesce(jsonb_agg(to_jsonb(people) order by name),'[]'::jsonb) from people
$function$;
CREATE OR REPLACE FUNCTION public.manager_outreach_report(p_token text, p_from date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
begin
 if public.manager_session_name(p_token) is null then return null; end if;
 return public.outreach_summary() || jsonb_build_object('period', public.outreach_period(p_from), 'board', public.outreach_board(p_from)) || case when exists(select 1 from public.manager_sessions ms join public.manager_access ma on ma.id=ms.manager_id and ma.active where ma.id='21013689-873a-4078-9c60-267d793f9c45' and ms.token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and ms.expires_at>now()) then jsonb_build_object('birthdays',public.birthday_metrics(p_from)) else '{}'::jsonb end;
end; $function$;
