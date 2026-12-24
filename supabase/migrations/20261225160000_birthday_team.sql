create table public.birthday_pauses (
 seller_id uuid primary key references public.sellers(id) on delete cascade,
 resume_on date,
 paused_at timestamptz not null default now()
);
alter table public.birthday_pauses enable row level security;
revoke all on public.birthday_pauses from public,anon,authenticated;
create or replace function public.birthday_board(p_mode text,p_token text,p_ip text,p_action text default 'read',p_code text default '',p_date date default null,p_rows jsonb default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 sid uuid; today date:=public.outreach_today(); monday date:=today-(extract(isodow from today)::int-1);
 m int; n int; who text; result jsonb; target public.birthday_people;
begin
 if p_mode='seller' then
  sid:=public.outreach_seller(p_token,p_ip);
  if not exists(select 1 from public.seller_stores ss join public.stores t on t.id=ss.store_id and t.active
   where ss.seller_id=sid and t.id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3') then raise exception 'Sem acesso'; end if;
  select name into who from public.sellers where id=sid and active;
  if who is null then raise exception 'Sem acesso'; end if;
 elsif p_mode='manager' then
  if not exists(select 1 from public.manager_sessions s join public.manager_access a on a.id=s.manager_id and a.active
   where a.id='21013689-873a-4078-9c60-267d793f9c45' and s.token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and s.expires_at>now()) then raise exception 'Sem acesso'; end if;
 elsif p_mode='admin' then
  if auth.uid() is null or public.current_app_role()::text is distinct from 'admin' then raise exception 'Sem acesso'; end if;
 else raise exception 'Sem acesso'; end if;
 if p_action is distinct from 'read' then perform pg_advisory_xact_lock(905121); end if;
 if sid is not null and exists(select 1 from public.birthday_pauses bp where bp.seller_id=sid and (bp.resume_on is null or bp.resume_on>today)) then
  if p_action is distinct from 'read' then raise exception 'Participação pausada'; end if;
  return jsonb_build_object('paused',true,'today',today,'seller',who,'months',null,'calendar','[]'::jsonb,'rows','[]'::jsonb);
 end if;
 if p_action in ('pause','resume') then
  if sid is not null or not exists(select 1 from public.sellers s join public.seller_stores ss on ss.seller_id=s.id
   where ss.store_id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3' and s.active and s.id=p_code::uuid) then raise exception 'Sem acesso'; end if;
  if p_action='pause' then
   if p_date is not null and p_date<=today then raise exception 'Data de retorno inválida'; end if;
   insert into public.birthday_pauses(seller_id,resume_on) values(p_code::uuid,p_date)
   on conflict(seller_id) do update set resume_on=excluded.resume_on,paused_at=now();
   delete from public.birthday_contacts where seller_id=p_code::uuid and sent_at is null and occasion>=monday;
  else
   delete from public.birthday_pauses where seller_id=p_code::uuid;
  end if;
 elsif p_action='import' then
  if sid is not null or coalesce(jsonb_array_length(p_rows),0) not between 1 and 3000 then raise exception 'Lista inválida'; end if;
  m:=(p_rows->0->>'month')::int;
  if exists(select 1 from jsonb_array_elements(p_rows) e where (e->>'month')::int is distinct from m) then raise exception 'Mês inválido'; end if;
  delete from public.birthday_people b where b.month=m and not exists(select 1 from jsonb_array_elements(p_rows) x where x->>'code'=b.code);
  insert into public.birthday_people(code,name,month,day,phone)
   select code,name,month,day,phone from jsonb_to_recordset(p_rows) as x(code text,name text,month int,day int,phone text)
   on conflict(code) do update set name=excluded.name,month=excluded.month,day=excluded.day,phone=excluded.phone,updated_at=now();
 elsif p_action in ('take','release','sent') then
  if sid is null or p_date is null or p_date not between monday and monday+6 then raise exception 'Sem acesso'; end if;
  select * into target from public.birthday_people where code=p_code and day=extract(day from p_date) and month=extract(month from p_date) for update;
  if not found then raise exception 'Cadastro alterado'; end if;
  if p_action='take' then
   insert into public.birthday_contacts(code,occasion,seller_id) values(p_code,p_date,sid) on conflict do nothing;
  elsif p_action='release' then
   delete from public.birthday_contacts where code=p_code and occasion=p_date and seller_id=sid and sent_at is null;
  else
   if target.phone='' or p_date>today or exists(select 1 from public.outreach_events where contact_key=public.outreach_key(target.phone) and status='naoquer') then raise exception 'Contato indisponível'; end if;
   update public.birthday_contacts set sent_at=now() where code=p_code and occasion=p_date and seller_id=sid and sent_at is null;
  end if;
  get diagnostics n=row_count;
  if n<>1 then raise exception 'Lista alterada'; end if;
 elsif p_action is distinct from 'read' then raise exception 'Ação inválida'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('code',b.code,'name',b.name,'date',d.dt,'owner',s.name,'mine',coalesce(c.seller_id=sid,false),'sent',c.sent_at,
 'available',ok.allowed,'phone',case when c.seller_id=sid and ok.allowed and c.sent_at is null and d.dt<=today then b.phone end)
 order by d.dt,b.name),'[]'::jsonb) into result
 from (select monday+i dt from generate_series(0,6) i) d
 join public.birthday_people b on b.month=extract(month from d.dt) and b.day=extract(day from d.dt)
 left join public.birthday_contacts c on c.code=b.code and c.occasion=d.dt
 left join public.sellers s on s.id=c.seller_id
 cross join lateral (select case when b.phone='' then false else not exists(select 1 from public.outreach_events e where e.contact_key=public.outreach_key(b.phone) and e.status='naoquer') end allowed) ok;
 return jsonb_build_object('today',today,'seller',who,'rows',result,'team',case when sid is null then (
 select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'paused',bp.seller_id is not null,'resume',bp.resume_on,
 'pending',(select count(*) from public.birthday_contacts c where c.seller_id=s.id and c.sent_at is null and c.occasion>=monday)) order by s.name)
 from public.sellers s join public.seller_stores ss on ss.seller_id=s.id
 left join public.birthday_pauses bp on bp.seller_id=s.id and (bp.resume_on is null or bp.resume_on>today)
 where s.active and ss.store_id='2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3'
 ) end,'calendar',(select coalesce(jsonb_agg(t order by t.month,t.day),'[]'::jsonb) from (
 select b.month,b.day,count(*) as total,case when sid is null then jsonb_agg(jsonb_build_object('name',b.name,'code',b.code,'mobile',b.phone<>'') order by b.name,b.code) else null end as people
 from public.birthday_people b group by b.month,b.day
 )t),'months',(select jsonb_agg(x order by x.month) from (select month,count(*) total,max(updated_at) stamp from public.birthday_people group by month)x));
end;$$;
