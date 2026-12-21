-- Clientes das vendedoras: a planilha de compradores de cada vendedora, o potencial
-- de cada cliente e o acompanhamento dos contatos pelo WhatsApp.
-- Cada vendedora só enxerga os próprios clientes (pelo login da área do vendedor).
-- O dono (admin/gestor) e a gerente veem o resumo de todas.
-- Não altera nenhuma tabela existente.

create table if not exists public.seller_customers (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers (id) on delete cascade,
  code text not null,
  name text not null,
  store_code text,
  ddd text,
  phones text[] not null default '{}',
  whatsapp text,
  buys jsonb not null default '{}'::jsonb,
  total numeric(14, 2) not null default 0,
  last_year integer,
  status text not null default 'pendente',
  status_at timestamptz,
  note text,
  sent_count integer not null default 0,
  last_sent_at timestamptz,
  in_sheet boolean not null default true,
  imported_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint seller_customers_status check (status in ('pendente', 'avisado', 'respondeu', 'vaivir', 'comprou', 'naoquer', 'semzap')),
  constraint seller_customers_whatsapp check (whatsapp is null or whatsapp ~ '^55[0-9]{10,11}$'),
  constraint seller_customers_note_len check (note is null or char_length(note) <= 300),
  unique (seller_id, code)
);

create index if not exists seller_customers_seller_idx on public.seller_customers (seller_id, status);

create table if not exists public.seller_customer_events (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.seller_customers (id) on delete cascade,
  seller_id uuid not null references public.sellers (id) on delete cascade,
  kind text not null check (kind in ('enviado', 'status')),
  status text,
  day date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at timestamptz not null default now()
);

create index if not exists seller_customer_events_day_idx on public.seller_customer_events (seller_id, kind, day);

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

alter table public.seller_customers enable row level security;
alter table public.seller_customer_events enable row level security;
alter table public.outreach_settings enable row level security;
-- Sem policies: ninguém lê as tabelas direto. Tudo passa pelas funções abaixo.
revoke all on public.seller_customers, public.seller_customer_events, public.outreach_settings from anon, authenticated;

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

create or replace function public.outreach_settings_json() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('campaign', campaign, 'promo', promo, 'store_label', store_label,
    'daily_ideal', daily_ideal, 'daily_max', daily_max, 'gap_seconds', gap_seconds)
  from public.outreach_settings where id = 1
$$;

-- Resumo por vendedora (usado pelo dono e pela gerente).
create or replace function public.outreach_summary() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'settings', public.outreach_settings_json(),
    'today', public.outreach_today(),
    'sellers', coalesce((
      select jsonb_agg(row order by row->>'name') from (
        select jsonb_build_object(
          'id', s.id, 'name', s.name,
          'customers', count(c.id),
          'whatsapp', count(c.id) filter (where c.whatsapp is not null),
          'total', coalesce(sum(c.total), 0),
          'stopped', count(c.id) filter (where c.last_year is null or c.last_year <= extract(year from public.outreach_today())::int - 2),
          'contacted', count(c.id) filter (where c.status not in ('pendente', 'semzap')),
          'answered', count(c.id) filter (where c.status in ('respondeu', 'vaivir', 'comprou', 'naoquer')),
          'coming', count(c.id) filter (where c.status in ('vaivir', 'comprou')),
          'bought', count(c.id) filter (where c.status = 'comprou'),
          'optout', count(c.id) filter (where c.status = 'naoquer'),
          'imported_at', max(c.imported_at),
          'days', coalesce((
            select jsonb_object_agg(e.day::text, e.n) from (
              select day, count(*) n from public.seller_customer_events
              where seller_id = s.id and kind = 'enviado' and day > public.outreach_today() - 14
              group by day) e), '{}'::jsonb)
        ) as row
        from public.sellers s
        join public.seller_customers c on c.seller_id = s.id and c.in_sheet
        group by s.id, s.name
      ) t), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------------
-- Área da vendedora (login do portal do vendedor)
-- ---------------------------------------------------------------------------

create or replace function public.seller_customers_list(p_token text, p_ip_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  return jsonb_build_object(
    'settings', public.outreach_settings_json(),
    'today', public.outreach_today(),
    'last_sent_at', (select max(last_sent_at) from public.seller_customers where seller_id = v_seller),
    'days', coalesce((
      select jsonb_object_agg(day::text, n) from (
        select day, count(*) n from public.seller_customer_events
        where seller_id = v_seller and kind = 'enviado' and day > public.outreach_today() - 14
        group by day) d), '{}'::jsonb),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'code', c.code, 'name', c.name, 'ddd', c.ddd, 'phones', to_jsonb(c.phones),
        'whatsapp', c.whatsapp, 'buys', c.buys, 'total', c.total, 'last_year', c.last_year,
        'status', c.status, 'status_at', c.status_at, 'note', c.note,
        'sent_count', c.sent_count, 'last_sent_at', c.last_sent_at))
      from public.seller_customers c where c.seller_id = v_seller and c.in_sheet), '[]'::jsonb)
  );
end;
$$;

-- Recebe a planilha já lida no navegador. Atualiza os valores e mantém o acompanhamento.
-- Clientes que saíram da planilha ficam guardados, mas não aparecem mais.
create or replace function public.seller_customers_import(p_token text, p_ip_hash text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
  v_new integer;
  v_total integer;
begin
  perform public.portal_rate_hit('import:' || v_seller::text, 20, interval '1 hour');
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'A planilha não tem clientes.';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'A planilha tem clientes demais (máximo 5000).';
  end if;

  create temp table if not exists outreach_import (
    code text, name text, store_code text, ddd text, phones text[], whatsapp text, buys jsonb, total numeric, last_year integer
  ) on commit drop;
  delete from outreach_import;
  insert into outreach_import
  select distinct on (left(btrim(r->>'code'), 80))
    left(btrim(r->>'code'), 80),
    left(btrim(r->>'name'), 120),
    nullif(left(btrim(coalesce(r->>'store_code', '')), 20), ''),
    nullif(left(regexp_replace(coalesce(r->>'ddd', ''), '[^0-9]', '', 'g'), 2), ''),
    coalesce((select array_agg(left(btrim(p), 30)) from (select jsonb_array_elements_text(case when jsonb_typeof(r->'phones') = 'array' then r->'phones' else '[]'::jsonb end) p limit 4) x where btrim(p) <> ''), '{}'),
    case when coalesce(r->>'whatsapp', '') ~ '^55[0-9]{10,11}$' then r->>'whatsapp' end,
    coalesce((select jsonb_object_agg(k, round(greatest(0, least(v::numeric, 10000000)), 2))
      from jsonb_each_text(case when jsonb_typeof(r->'buys') = 'object' then r->'buys' else '{}'::jsonb end) b(k, v)
      where k ~ '^(19|20)[0-9]{2}$' and v ~ '^-?[0-9]+(\.[0-9]+)?$'), '{}'::jsonb),
    case when coalesce(r->>'total', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then round(greatest(0, least((r->>'total')::numeric, 100000000)), 2) else 0 end,
    case when coalesce(r->>'last_year', '') ~ '^(19|20)[0-9]{2}$' then (r->>'last_year')::integer end
  from jsonb_array_elements(p_rows) r
  where coalesce(btrim(r->>'code'), '') <> '' and coalesce(btrim(r->>'name'), '') <> '';

  select count(*) into v_total from outreach_import;
  if v_total = 0 then raise exception 'A planilha não tem clientes.'; end if;
  select count(*) into v_new from outreach_import i
    where not exists (select 1 from public.seller_customers c where c.seller_id = v_seller and c.code = i.code);

  update public.seller_customers set in_sheet = false where seller_id = v_seller;
  insert into public.seller_customers (seller_id, code, name, store_code, ddd, phones, whatsapp, buys, total, last_year, in_sheet, imported_at)
  select v_seller, code, name, store_code, ddd, phones, whatsapp, buys, total, last_year, true, now() from outreach_import
  on conflict (seller_id, code) do update set
    name = excluded.name, store_code = excluded.store_code, ddd = excluded.ddd, phones = excluded.phones,
    whatsapp = excluded.whatsapp, buys = excluded.buys, total = excluded.total, last_year = excluded.last_year,
    in_sheet = true, imported_at = now();

  return jsonb_build_object('total', v_total, 'new', v_new);
end;
$$;

-- Registra que a vendedora abriu o WhatsApp do cliente. Trava no limite do dia.
create or replace function public.seller_customer_sent(p_token text, p_ip_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
  v_set public.outreach_settings;
  v_today integer;
  v_last timestamptz;
  v_customer public.seller_customers;
begin
  select * into v_set from public.outreach_settings where id = 1;
  select * into v_customer from public.seller_customers where id = p_id and seller_id = v_seller for update;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  if v_customer.whatsapp is null then raise exception 'Este cliente não tem WhatsApp.'; end if;
  if v_customer.status = 'naoquer' then raise exception 'Este cliente pediu para não receber mensagens.'; end if;
  perform pg_advisory_xact_lock(hashtext('outreach:' || v_seller::text));
  select count(*) into v_today from public.seller_customer_events where seller_id = v_seller and kind = 'enviado' and day = public.outreach_today();
  if v_today >= v_set.daily_max then
    raise exception 'Limite de % mensagens de hoje atingido. Continue amanhã.', v_set.daily_max;
  end if;
  select max(created_at) into v_last from public.seller_customer_events where seller_id = v_seller and kind = 'enviado';
  if v_last is not null and v_last > now() - make_interval(secs => least(v_set.gap_seconds, 60)) then
    raise exception 'Espere um pouco entre uma mensagem e outra.';
  end if;
  insert into public.seller_customer_events (customer_id, seller_id, kind) values (p_id, v_seller, 'enviado');
  update public.seller_customers set
    sent_count = sent_count + 1, last_sent_at = now(),
    status = case when status in ('pendente', 'avisado', 'semzap') then 'avisado' else status end,
    status_at = case when status in ('pendente', 'avisado', 'semzap') then now() else status_at end
  where id = p_id;
  return jsonb_build_object('sent_today', v_today + 1, 'daily_ideal', v_set.daily_ideal, 'daily_max', v_set.daily_max);
end;
$$;

create or replace function public.seller_customer_update(p_token text, p_ip_hash text, p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
  v_old text;
begin
  if p_status is not null and p_status not in ('pendente', 'avisado', 'respondeu', 'vaivir', 'comprou', 'naoquer', 'semzap') then
    raise exception 'Situação inválida.';
  end if;
  select status into v_old from public.seller_customers where id = p_id and seller_id = v_seller;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  update public.seller_customers set
    status = coalesce(p_status, status),
    status_at = case when p_status is not null and p_status <> v_old then now() else status_at end,
    note = case when p_note is null then note else nullif(left(btrim(p_note), 300), '') end
  where id = p_id;
  if p_status is not null and p_status <> v_old then
    insert into public.seller_customer_events (customer_id, seller_id, kind, status) values (p_id, v_seller, 'status', p_status);
  end if;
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

revoke all on function public.outreach_seller(text, text), public.outreach_settings_json(), public.outreach_summary() from public, anon, authenticated;
grant execute on function public.seller_customers_list(text, text), public.seller_customers_import(text, text, jsonb),
  public.seller_customer_sent(text, text, uuid), public.seller_customer_update(text, text, uuid, text, text),
  public.manager_outreach_overview(text) to anon, authenticated;
grant execute on function public.outreach_overview(), public.outreach_settings_save(text, text, text, integer, integer, integer) to authenticated;
