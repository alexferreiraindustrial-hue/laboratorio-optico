-- Clientes das vendedoras pelo WhatsApp, SEM guardar dados de clientes.
-- A planilha fica só no navegador da vendedora, durante o dia. Nome, telefone e valores
-- de cliente nunca chegam a ser gravados aqui. O banco guarda apenas:
--   * contagens do dia (mensagens enviadas, respostas, compras), para o limite e o painel;
--   * um código embaralhado do celular (HMAC com chave secreta), que não volta a ser o número,
--     para avisar que aquele cliente já recebeu mensagem e evitar repetir (risco de bloqueio);
--   * o resumo da última planilha (quantidade de clientes e valor total), sem nomes.
-- Não altera nenhuma tabela existente.

create table if not exists public.outreach_events (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers (id) on delete cascade,
  contact_key text not null check (contact_key ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('enviado', 'status')),
  status text check (status is null or status in ('pendente', 'avisado', 'respondeu', 'vaivir', 'comprou', 'naoquer')),
  day date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at timestamptz not null default now()
);

create index if not exists outreach_events_day_idx on public.outreach_events (seller_id, kind, day);
create index if not exists outreach_events_key_idx on public.outreach_events (seller_id, contact_key, created_at desc);

create table if not exists public.outreach_uploads (
  seller_id uuid primary key references public.sellers (id) on delete cascade,
  customers integer not null default 0 check (customers between 0 and 5000),
  whatsapp integer not null default 0 check (whatsapp between 0 and 5000),
  total numeric(14, 2) not null default 0 check (total >= 0),
  stopped integer not null default 0 check (stopped between 0 and 5000),
  day date not null,
  updated_at timestamptz not null default now()
);

-- Campanha do mês e limites de envio, iguais para todas as vendedoras.
create table if not exists public.outreach_settings (
  id integer primary key default 1 check (id = 1),
  campaign text not null default 'natal',
  promo text not null default '',
  store_label text not null default 'Gold Finger',
  daily_ideal integer not null default 9 check (daily_ideal between 1 and 19),
  daily_max integer not null default 19 check (daily_max between 1 and 19),
  gap_seconds integer not null default 90 check (gap_seconds between 30 and 900),
  updated_at timestamptz not null default now(),
  constraint outreach_settings_ideal check (daily_ideal <= daily_max),
  constraint outreach_settings_promo_len check (char_length(promo) <= 160)
);
insert into public.outreach_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.outreach_secret (
  id integer primary key default 1 check (id = 1),
  pepper bytea not null default extensions.gen_random_bytes(32)
);
insert into public.outreach_secret (id) values (1) on conflict (id) do nothing;

alter table public.outreach_events enable row level security;
alter table public.outreach_uploads enable row level security;
alter table public.outreach_settings enable row level security;
alter table public.outreach_secret enable row level security;
-- Sem policies: ninguém lê as tabelas direto. Tudo passa pelas funções abaixo.
revoke all on public.outreach_events, public.outreach_uploads, public.outreach_settings, public.outreach_secret from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funções internas
-- ---------------------------------------------------------------------------

create or replace function public.outreach_today() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function public.outreach_seller(p_token text, p_ip_hash text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_cred public.portal_credentials;
begin
  v_cred := public.portal_credential(p_token, p_ip_hash);
  if v_cred.subject_type <> 'seller' then
    raise exception 'Este acesso não é de um vendedor.';
  end if;
  return v_cred.seller_id;
end;
$$;

-- Código embaralhado do celular. O número é usado só no cálculo e não é gravado.
create or replace function public.outreach_key(p_phone text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_digits text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if v_digits !~ '^55[0-9]{10,11}$' then
    raise exception 'Telefone de WhatsApp inválido.';
  end if;
  return encode(extensions.hmac(convert_to(v_digits, 'UTF8'), (select pepper from public.outreach_secret where id = 1), 'sha256'), 'hex');
end;
$$;

create or replace function public.outreach_settings_json() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('campaign', campaign, 'promo', promo, 'store_label', store_label,
    'daily_ideal', daily_ideal, 'daily_max', daily_max, 'gap_seconds', gap_seconds)
  from public.outreach_settings where id = 1
$$;

-- Situação mais recente de cada cliente (pelo código), de uma vendedora.
create or replace function public.outreach_latest(p_seller uuid)
returns table (contact_key text, status text, last_sent date)
language sql stable security definer set search_path = public as $$
  select e.contact_key,
    coalesce((select x.status from public.outreach_events x where x.seller_id = p_seller and x.contact_key = e.contact_key and x.kind = 'status' order by x.created_at desc limit 1), 'avisado'),
    max(e.day) filter (where e.kind = 'enviado')
  from public.outreach_events e
  where e.seller_id = p_seller
  group by e.contact_key
$$;

create or replace function public.outreach_days(p_seller uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(day::text, n), '{}'::jsonb) from (
    select day, count(*) n from public.outreach_events
    where seller_id = p_seller and kind = 'enviado' and day > public.outreach_today() - 14
    group by day) d
$$;

-- Resumo por vendedora (dono e gerente). Só números.
create or replace function public.outreach_summary() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'settings', public.outreach_settings_json(),
    'today', public.outreach_today(),
    'sellers', coalesce((
      select jsonb_agg(row order by row->>'name') from (
        select jsonb_build_object(
          'id', s.id, 'name', s.name,
          'customers', coalesce(u.customers, 0), 'whatsapp', coalesce(u.whatsapp, 0),
          'total', coalesce(u.total, 0), 'stopped', coalesce(u.stopped, 0),
          'contacted', (select count(*) from public.outreach_latest(s.id) l where l.last_sent is not null),
          'answered', (select count(*) from public.outreach_latest(s.id) l where l.status in ('respondeu', 'vaivir', 'comprou', 'naoquer')),
          'coming', (select count(*) from public.outreach_latest(s.id) l where l.status in ('vaivir', 'comprou')),
          'bought', (select count(*) from public.outreach_latest(s.id) l where l.status = 'comprou'),
          'optout', (select count(*) from public.outreach_latest(s.id) l where l.status = 'naoquer'),
          'imported_at', u.updated_at,
          'days', public.outreach_days(s.id)
        ) as row
        from public.sellers s
        left join public.outreach_uploads u on u.seller_id = s.id
        where u.seller_id is not null or exists (select 1 from public.outreach_events e where e.seller_id = s.id)
      ) t), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------------
-- Área da vendedora (login do portal do vendedor)
-- ---------------------------------------------------------------------------

-- Estado do dia. p_phones são os celulares da planilha aberta no navegador: servem só
-- para responder quem já recebeu mensagem. Não são gravados.
create or replace function public.seller_outreach_state(p_token text, p_ip_hash text, p_phones text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  if coalesce(array_length(p_phones, 1), 0) > 5000 then
    raise exception 'A planilha tem clientes demais (máximo 5000).';
  end if;
  return jsonb_build_object(
    'settings', public.outreach_settings_json(),
    'today', public.outreach_today(),
    'last_sent_at', (select max(created_at) from public.outreach_events where seller_id = v_seller and kind = 'enviado'),
    'days', public.outreach_days(v_seller),
    'contacts', coalesce((
      select jsonb_object_agg(p.phone, jsonb_build_object('status', l.status, 'last_sent', l.last_sent))
      from (select distinct phone from unnest(coalesce(p_phones, '{}')) phone where phone ~ '^55[0-9]{10,11}$') p
      join public.outreach_latest(v_seller) l on l.contact_key = public.outreach_key(p.phone)), '{}'::jsonb)
  );
end;
$$;

-- Resumo da planilha carregada (sem nomes nem telefones).
create or replace function public.seller_outreach_upload(p_token text, p_ip_hash text, p_customers integer, p_whatsapp integer, p_total numeric, p_stopped integer) returns void
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  perform public.portal_rate_hit('upload:' || v_seller::text, 30, interval '1 hour');
  insert into public.outreach_uploads (seller_id, customers, whatsapp, total, stopped, day, updated_at)
  values (v_seller, least(greatest(coalesce(p_customers, 0), 0), 5000), least(greatest(coalesce(p_whatsapp, 0), 0), 5000),
    least(greatest(coalesce(p_total, 0), 0), 1000000000), least(greatest(coalesce(p_stopped, 0), 0), 5000), public.outreach_today(), now())
  on conflict (seller_id) do update set customers = excluded.customers, whatsapp = excluded.whatsapp, total = excluded.total,
    stopped = excluded.stopped, day = excluded.day, updated_at = now();
end;
$$;

-- Registra que a vendedora abriu o WhatsApp do cliente. Trava no limite do dia.
create or replace function public.seller_outreach_sent(p_token text, p_ip_hash text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
  v_key text := public.outreach_key(p_phone);
  v_set public.outreach_settings;
  v_today integer;
  v_last timestamptz;
begin
  select * into v_set from public.outreach_settings where id = 1;
  perform pg_advisory_xact_lock(hashtext('outreach:' || v_seller::text));
  if exists (select 1 from public.outreach_latest(v_seller) l where l.contact_key = v_key and l.status = 'naoquer') then
    raise exception 'Este cliente pediu para não receber mensagens.';
  end if;
  select count(*) into v_today from public.outreach_events where seller_id = v_seller and kind = 'enviado' and day = public.outreach_today();
  if v_today >= v_set.daily_max then
    raise exception 'Limite de % mensagens de hoje atingido. Continue amanhã.', v_set.daily_max;
  end if;
  select max(created_at) into v_last from public.outreach_events where seller_id = v_seller and kind = 'enviado';
  if v_last is not null and v_last > now() - make_interval(secs => least(v_set.gap_seconds, 60)) then
    raise exception 'Espere um pouco entre uma mensagem e outra.';
  end if;
  insert into public.outreach_events (seller_id, contact_key, kind) values (v_seller, v_key, 'enviado');
  return jsonb_build_object('sent_today', v_today + 1, 'daily_ideal', v_set.daily_ideal, 'daily_max', v_set.daily_max);
end;
$$;

create or replace function public.seller_outreach_status(p_token text, p_ip_hash text, p_phone text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  if p_status not in ('pendente', 'avisado', 'respondeu', 'vaivir', 'comprou', 'naoquer') then
    raise exception 'Situação inválida.';
  end if;
  perform public.portal_rate_hit('status:' || v_seller::text, 600, interval '1 hour');
  insert into public.outreach_events (seller_id, contact_key, kind, status) values (v_seller, public.outreach_key(p_phone), 'status', p_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- Dono (admin/gestor) e gerente
-- ---------------------------------------------------------------------------

create or replace function public.outreach_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then
    raise exception 'Apenas gestor ou administrador vê os clientes das vendedoras.';
  end if;
  return public.outreach_summary();
end;
$$;

create or replace function public.manager_outreach_overview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.manager_session_name(p_token) is null then return null; end if;
  return public.outreach_summary();
end;
$$;

create or replace function public.outreach_settings_save(p_campaign text, p_promo text, p_store_label text, p_ideal integer, p_max integer, p_gap integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then
    raise exception 'Apenas gestor ou administrador muda a campanha.';
  end if;
  if p_campaign not in ('natal', 'anonovo', 'promo', 'colecao', 'maes', 'namorados', 'pais', 'aulas') then
    raise exception 'Campanha inválida.';
  end if;
  if p_ideal is null or p_max is null or p_ideal < 1 or p_max > 19 or p_ideal > p_max then
    raise exception 'O ideal deve ser de 1 até o máximo, e o máximo no máximo 19.';
  end if;
  update public.outreach_settings set
    campaign = p_campaign,
    promo = left(btrim(coalesce(p_promo, '')), 160),
    store_label = coalesce(nullif(left(btrim(coalesce(p_store_label, '')), 40), ''), 'Gold Finger'),
    daily_ideal = p_ideal, daily_max = p_max,
    gap_seconds = greatest(30, least(coalesce(p_gap, 90), 900)),
    updated_at = now()
  where id = 1;
end;
$$;

revoke all on function public.outreach_seller(text, text), public.outreach_key(text), public.outreach_settings_json(),
  public.outreach_latest(uuid), public.outreach_days(uuid), public.outreach_summary() from public, anon, authenticated;
grant execute on function public.seller_outreach_state(text, text, text[]), public.seller_outreach_upload(text, text, integer, integer, numeric, integer),
  public.seller_outreach_sent(text, text, text), public.seller_outreach_status(text, text, text, text),
  public.manager_outreach_overview(text) to anon, authenticated;
grant execute on function public.outreach_overview(), public.outreach_settings_save(text, text, text, integer, integer, integer) to authenticated;
