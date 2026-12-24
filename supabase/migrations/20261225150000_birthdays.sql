create table public.birthday_people(
 code text primary key check(code ~ '^[a-zA-Z0-9-]{1,32}$'), name text not null check(length(trim(name)) between 1 and 180),
 month int not null check(month between 1 and 12), day int not null check(day between 1 and 31),
 phone text not null check(phone='' or phone ~ '^55[1-9][0-9]9[0-9]{8}$'), updated_at timestamptz not null default now(),
 check(make_date(2000,month,day) is not null)
);
create table public.birthday_contacts(
 code text not null, occasion date not null, seller_id uuid not null references public.sellers(id),
 sent_at timestamptz, primary key(code,occasion)
);
alter table public.birthday_people enable row level security;
alter table public.birthday_contacts enable row level security;
revoke all on public.birthday_people,public.birthday_contacts from anon,authenticated,public;

create function public.birthday_board(p_mode text,p_token text,p_ip text,p_action text default 'read',p_code text default '',p_date date default null,p_rows jsonb default null)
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
 if p_action='import' then
  if sid is not null or coalesce(jsonb_array_length(p_rows),0) not between 1 and 3000 then raise exception 'Lista inválida'; end if;
  m:=(p_rows->0->>'month')::int;
  perform pg_advisory_xact_lock(905121);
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
 return jsonb_build_object('today',today,'seller',who,'rows',result,'months',(select jsonb_agg(x order by x.month) from (select month,count(*) total,max(updated_at) stamp from public.birthday_people group by month)x));
end;$$;
revoke all on function public.birthday_board(text,text,text,text,text,date,jsonb) from public;
grant execute on function public.birthday_board(text,text,text,text,text,date,jsonb) to anon,authenticated;