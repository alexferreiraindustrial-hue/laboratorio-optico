-- Acesso do Marketing: entra pela mesma tela da gerente, vê os mesmos dados e também manda mensagem.
-- O envio fica no nome de quem está marcado como marketing na equipe de aniversariantes (birthday_roster.marketing),
-- e as vendedoras recebem uma etiqueta quando o cliente é o mesmo.
-- Metas, fotos, planilha de aniversariantes e pausas da equipe continuam só com a gerente e o dono.
-- As funções que já estão no ar são alteradas por trecho: se algum trecho não for o esperado, nada é gravado.
begin;

alter table public.manager_access add column if not exists marketing_seller_id uuid references public.sellers (id);
create index if not exists outreach_events_contact_idx on public.outreach_events (contact_key, created_at desc);

-- Quem envia pelo acesso do marketing; nulo para a gerente e para sessão vencida.
create or replace function public.marketing_seller(p_token text) returns uuid
language sql stable security definer set search_path = public as $$
  select m.marketing_seller_id from public.manager_sessions s
  join public.manager_access m on m.id = s.manager_id and m.active
  join public.sellers v on v.id = m.marketing_seller_id and v.active
  where p_token is not null and s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and s.expires_at > now()
$$;

create or replace function public.manager_role(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', n, 'marketing', public.marketing_seller(p_token) is not null)
  from public.manager_session_name(p_token) n where n is not null
$$;

create or replace function public.is_marketing_seller(p_seller uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.birthday_roster r where r.seller_id = p_seller and r.marketing)
$$;

-- "Não quero receber" dito ao marketing vale para a vendedora; dito a qualquer vendedora vale para o marketing.
create or replace function public.outreach_optout(p_seller uuid, p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from (
      select distinct on (e.seller_id) e.seller_id, e.status from public.outreach_events e
      where e.contact_key = p_key and e.kind = 'status' and e.seller_id <> p_seller
        and (public.is_marketing_seller(p_seller) or public.is_marketing_seller(e.seller_id))
      order by e.seller_id, e.created_at desc) l
    where l.status = 'naoquer')
$$;

-- Etiquetas: quem mais já falou com estes telefones nos últimos 60 dias.
-- A vendedora vê só os envios do marketing; o marketing vê os de todas. Só responde aos telefones perguntados.
create or replace function public.outreach_marks(p_seller uuid, p_phones text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  with ph as materialized (
    select p.phone, public.outreach_key(p.phone) as contact_key
    from (select distinct phone from unnest(coalesce(p_phones, '{}')) phone where phone ~ '^55[0-9]{10,11}$') p
  ), senders as materialized (
    select s.id, s.name from public.sellers s
    where s.id <> p_seller and (public.is_marketing_seller(p_seller) or public.is_marketing_seller(s.id))
  ), marks as (
    select ph.phone, s.name as by, 'posvenda' as kind, max(e.created_at) as at,
      (select x.status from public.outreach_events x where x.seller_id = s.id and x.contact_key = ph.contact_key and x.kind = 'status' order by x.created_at desc limit 1) as status
    from ph join public.outreach_events e on e.contact_key = ph.contact_key and e.kind = 'enviado'
    join senders s on s.id = e.seller_id
    group by ph.phone, ph.contact_key, s.id, s.name
    union all
    select ph.phone, s.name, 'aniversario', max(c.sent_at), null
    from ph join public.birthday_people b on b.phone = ph.phone
    join public.birthday_contacts c on c.code = b.code and c.sent_at is not null
    join senders s on s.id = coalesce(c.handling, c.seller_id)
    group by ph.phone, s.id, s.name
  )
  select coalesce(jsonb_object_agg(phone, list), '{}'::jsonb) from (
    select phone, jsonb_agg(jsonb_build_object('by', by, 'kind', kind, 'at', at, 'status', status) order by at desc) as list
    from marks where at > now() - interval '60 days' or status = 'naoquer' group by phone) t
$$;

-- Cria o acesso do marketing ou troca a senha. Não transforma o login da gerente em marketing.
create or replace function public.save_marketing_access(p_name text, p_login text, p_password text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_seller uuid;
  v_login text := lower(btrim(p_login));
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then raise exception 'Apenas administrador ou gestor cria o acesso do marketing.'; end if;
  if p_password is null or char_length(p_password) < 8 or octet_length(p_password) > 64 or btrim(p_password) = '' then raise exception 'Use uma senha de 8 a 64 caracteres.'; end if;
  select s.id into v_seller from public.birthday_roster r join public.sellers s on s.id = r.seller_id and s.active where r.marketing order by s.name limit 1;
  if v_seller is null then raise exception 'Não há ninguém marcado como marketing na equipe.'; end if;
  if exists (select 1 from public.manager_access where login = v_login and marketing_seller_id is null) then raise exception 'Este login já é da gerente. Use outro para o marketing.'; end if;
  insert into public.manager_access (name, login, password_hash, created_by, marketing_seller_id)
  values (btrim(p_name), v_login, extensions.crypt(p_password, extensions.gen_salt('bf')), auth.uid(), v_seller)
  on conflict (login) do update set name = excluded.name, password_hash = excluded.password_hash, active = true, marketing_seller_id = excluded.marketing_seller_id
  returning id into v_id;
  delete from public.manager_sessions where manager_id = v_id;
end;
$$;

-- A lista de acessos passa a dizer quais são do marketing.
drop function if exists public.list_manager_access();
create function public.list_manager_access() returns table (id uuid, name text, login text, active boolean, last_login_at timestamptz, marketing boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then return; end if;
  return query select m.id, m.name, m.login, m.active, m.last_login_at, m.marketing_seller_id is not null from public.manager_access m order by m.name;
end;
$$;

do $patch$
declare
  item record;
  src text;
begin
  for item in select * from (values
    -- O acesso do marketing usa as mesmas funções de envio das vendedoras.
    ('public.outreach_seller(text,text)', 'v_cred := public.portal_credential(p_token, p_ip_hash);',
     'if public.marketing_seller(p_token) is not null then return public.marketing_seller(p_token); end if; v_cred := public.portal_credential(p_token, p_ip_hash);'),
    ('public.seller_outreach_state(text,text,text[])', '''last_sent_at'', (select max(created_at)',
     '''marks'', public.outreach_marks(v_seller, p_phones), ''last_sent_at'', (select max(created_at)'),
    ('public.seller_outreach_sent(text,text,text)', 'l.status = ''naoquer'') then',
     'l.status = ''naoquer'') or public.outreach_optout(v_seller, v_key) then'),
    -- Metas e fotos: só dono e gerente. Mensagens: também o marketing.
    ('public.outreach_can_manage(text)', 'public.manager_session_name(p_token) is not null',
     'public.manager_session_name(p_token) is not null and public.marketing_seller(p_token) is null'),
    ('public.outreach_messages_list(text,date)', 'not public.outreach_can_manage(p_token)',
     'not (public.outreach_can_manage(p_token) or public.marketing_seller(p_token) is not null)'),
    ('public.manager_outreach_report(text,date)', 'ma.id=''21013689-873a-4078-9c60-267d793f9c45''',
     '(ma.id=''21013689-873a-4078-9c60-267d793f9c45'' or ma.marketing_seller_id is not null)'),
    -- Aniversariantes: o marketing vê a equipe e os nomes do mês; e aparece quem já falou com o cliente no pós-venda.
    ('public.birthday_board(text,text,text,text,text,date,jsonb)', '''team'',case when sid is null then',
     '''team'',case when sid is null or marketing_user then'),
    ('public.birthday_board(text,text,text,text,text,date,jsonb)', 'case when sid is null then jsonb_agg(',
     'case when sid is null or marketing_user then jsonb_agg('),
    ('public.birthday_board(text,text,text,text,text,date,jsonb)', '''available'',ok.allowed,',
     '''available'',ok.allowed,''contacted'',case when b.phone<>'''' then (select jsonb_build_object(''by'',pv.name,''at'',ev.created_at) from public.outreach_events ev join public.sellers pv on pv.id=ev.seller_id where ev.contact_key=public.outreach_key(b.phone) and ev.kind=''enviado'' and ev.created_at>now()-interval ''60 days'' and ev.seller_id is distinct from sid and (sid is null or marketing_user or public.is_marketing_seller(ev.seller_id)) order by ev.created_at desc limit 1) end,')
  ) as t(fn, old, new) loop
    src := pg_get_functiondef(item.fn::regprocedure);
    if position(item.new in src) > 0 then continue; end if;
    if (length(src) - length(replace(src, item.old, ''))) / length(item.old) <> 1 then
      raise exception 'A função % mudou: confira antes de aplicar.', item.fn;
    end if;
    execute replace(src, item.old, item.new);
  end loop;
end;
$patch$;

revoke all on function public.marketing_seller(text), public.manager_role(text), public.is_marketing_seller(uuid), public.outreach_optout(uuid, text),
  public.outreach_marks(uuid, text[]), public.save_marketing_access(text, text, text), public.list_manager_access() from public, anon, authenticated;
grant execute on function public.manager_role(text) to anon, authenticated;
grant execute on function public.save_marketing_access(text, text, text), public.list_manager_access() to authenticated;

commit;
