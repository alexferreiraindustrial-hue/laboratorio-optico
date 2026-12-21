-- Acompanhamento das vendedoras: metas (ótica e joias), vendas, fotos e resumo por ano de compra.
-- Continua sem guardar nome, telefone ou histórico de cliente:
--   * a venda guarda só vendedora, dia, tipo e valores, sem ligação com o cliente (nem com o código embaralhado);
--   * o resumo da planilha guarda só somas (por ano e por grupo).
-- Só acrescenta. O site anterior continua funcionando com este banco.

alter table public.outreach_settings add column if not exists recent_year integer not null default 2026
  check (recent_year between 2020 and 2100);

-- Somas da última planilha: compras recentes, potencial e total por ano.
alter table public.outreach_uploads
  add column if not exists recent_customers integer check (recent_customers between 0 and 5000),
  add column if not exists recent_total numeric(14, 2) check (recent_total >= 0),
  add column if not exists potential_customers integer check (potential_customers between 0 and 5000),
  add column if not exists potential_total numeric(14, 2) check (potential_total >= 0),
  add column if not exists by_year jsonb;

create table if not exists public.outreach_sales (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers (id) on delete cascade,
  kind text not null check (kind in ('otica', 'joia')),
  amount numeric(12, 2) not null check (amount > 0 and amount <= 1000000),
  -- Quanto o cliente costumava gastar por ano de compra. Só para calcular a diferença.
  previous numeric(12, 2) check (previous is null or (previous > 0 and previous <= 10000000)),
  day date not null default (now() at time zone 'America/Sao_Paulo')::date
);
create index if not exists outreach_sales_day_idx on public.outreach_sales (seller_id, day);

-- Meta mensal. Vale até ser trocada: o mês sem linha usa a última meta definida.
create table if not exists public.outreach_goals (
  seller_id uuid not null references public.sellers (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  otica numeric(12, 2) check (otica is null or (otica > 0 and otica <= 10000000)),
  joia numeric(12, 2) check (joia is null or (joia > 0 and joia <= 10000000)),
  updated_at timestamptz not null default now(),
  primary key (seller_id, month)
);

create table if not exists public.outreach_photos (
  seller_id uuid primary key references public.sellers (id) on delete cascade,
  image text not null check (char_length(image) <= 90000 and image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$'),
  updated_at timestamptz not null default now()
);

alter table public.outreach_sales enable row level security;
alter table public.outreach_goals enable row level security;
alter table public.outreach_photos enable row level security;
revoke all on public.outreach_sales, public.outreach_goals, public.outreach_photos from public, anon, authenticated;

create or replace function public.outreach_settings_json() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('campaign', campaign, 'promo', promo, 'store_label', store_label,
    'daily_ideal', daily_ideal, 'daily_max', daily_max, 'gap_seconds', gap_seconds, 'recent_year', recent_year)
  from public.outreach_settings where id = 1
$$;

create or replace function public.outreach_goal(p_seller uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('otica', g.otica, 'joia', g.joia) from public.outreach_goals g
    where g.seller_id = p_seller and g.month <= date_trunc('month', public.outreach_today())::date
    order by g.month desc limit 1), jsonb_build_object('otica', null, 'joia', null))
$$;

-- Vendas de uma vendedora desde um dia. "compared" e "previous" somam só as vendas com valor anterior conhecido.
create or replace function public.outreach_sales_sum(p_seller uuid, p_from date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'count', count(*),
    'otica', coalesce(sum(amount) filter (where kind = 'otica'), 0),
    'joia', coalesce(sum(amount) filter (where kind = 'joia'), 0),
    'compared', coalesce(sum(amount) filter (where previous is not null), 0),
    'previous', coalesce(sum(previous), 0))
  from public.outreach_sales where seller_id = p_seller and day >= p_from
$$;

create or replace function public.outreach_me(p_seller uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'photo', (select image from public.outreach_photos where seller_id = p_seller),
    'goal', public.outreach_goal(p_seller),
    'month', public.outreach_sales_sum(p_seller, date_trunc('month', public.outreach_today())::date),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'amount', x.amount, 'previous', x.previous, 'day', x.day) order by x.day desc, x.id)
      from (select * from public.outreach_sales where seller_id = p_seller and day >= date_trunc('month', public.outreach_today())::date order by day desc, id limit 60) x), '[]'::jsonb))
$$;

create or replace function public.seller_outreach_me(p_token text, p_ip_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return public.outreach_me(public.outreach_seller(p_token, p_ip_hash));
end;
$$;

-- Marca "comprou" e registra o valor. O telefone serve só para a situação; a venda não guarda de quem foi.
create or replace function public.seller_outreach_sale(p_token text, p_ip_hash text, p_phone text, p_kind text, p_amount numeric, p_previous numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  if p_kind is null or p_kind not in ('otica', 'joia') then raise exception 'Escolha ótica ou joia.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'Valor da venda inválido.'; end if;
  perform public.portal_rate_hit('sale:' || v_seller::text, 120, interval '1 hour');
  insert into public.outreach_events (seller_id, contact_key, kind, status) values (v_seller, public.outreach_key(p_phone), 'status', 'comprou');
  insert into public.outreach_sales (seller_id, kind, amount, previous)
  values (v_seller, p_kind, round(p_amount, 2), case when p_previous > 0 and p_previous <= 10000000 then round(p_previous, 2) end);
  return public.outreach_me(v_seller);
end;
$$;

-- Corrige lançamento errado. Só as próprias vendas, e só do mês atual.
create or replace function public.seller_outreach_sale_delete(p_token text, p_ip_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  delete from public.outreach_sales where id = p_id and seller_id = v_seller and day >= date_trunc('month', public.outreach_today())::date;
  if not found then raise exception 'Venda não encontrada neste mês.'; end if;
  return public.outreach_me(v_seller);
end;
$$;

-- Resumo da planilha, agora com compras recentes, potencial e somas por ano.
create or replace function public.seller_outreach_summary(p_token text, p_ip_hash text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
  v_years jsonb;
begin
  -- Só aceita anos com dois números; qualquer outra coisa é descartada.
  select jsonb_object_agg(k, jsonb_build_object('customers', least(greatest((v->>'customers')::numeric, 0), 5000)::integer, 'total', least(greatest((v->>'total')::numeric, 0), 1000000000)))
  into v_years
  from (select key k, value v from jsonb_each(case when jsonb_typeof(p_data->'by_year') = 'object' then p_data->'by_year' else '{}'::jsonb end) order by key desc limit 15) y
  where k ~ '^20[0-9]{2}$' and jsonb_typeof(v->'customers') = 'number' and jsonb_typeof(v->'total') = 'number';
  perform public.seller_outreach_upload(p_token, p_ip_hash, (p_data->>'customers')::integer, (p_data->>'whatsapp')::integer, (p_data->>'total')::numeric, (p_data->>'stopped')::integer);
  update public.outreach_uploads set
    recent_customers = least(greatest(coalesce((p_data->>'recent_customers')::integer, 0), 0), 5000),
    recent_total = least(greatest(coalesce((p_data->>'recent_total')::numeric, 0), 0), 1000000000),
    potential_customers = least(greatest(coalesce((p_data->>'potential_customers')::integer, 0), 0), 5000),
    potential_total = least(greatest(coalesce((p_data->>'potential_total')::numeric, 0), 0), 1000000000),
    by_year = v_years
  where seller_id = v_seller;
end;
$$;

-- Métricas do período. Conta a situação ATUAL de cada cliente (corrigir um toque errado corrige o número).
-- reached_* olha só quem recebeu mensagem no período, para as porcentagens nunca passarem de 100%.
create or replace function public.outreach_period(p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.outreach_today();
  v_from date := least(v_today, greatest(coalesce(p_from, date_trunc('month', v_today)::date), v_today - 400));
  v_ideal integer := (select daily_ideal from public.outreach_settings where id = 1);
begin
  return jsonb_build_object(
    'from', v_from, 'to', v_today, 'days', v_today - v_from + 1,
    'sellers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name,
        'sent', m.sent, 'active_days', m.active_days, 'goal_days', m.goal_days, 'last_sent_at', m.last_sent_at,
        'reached', c.reached, 'repeated', c.repeated,
        'answered', c.answered, 'coming', c.coming, 'bought', c.bought, 'optout', c.optout,
        'reached_answered', c.reached_answered, 'reached_bought', c.reached_bought,
        'sheet_at', (select u.updated_at from public.outreach_uploads u where u.seller_id = s.id)
      ) order by s.name)
      from public.sellers s
      cross join lateral (
        select coalesce(sum(d.n) filter (where d.day >= v_from), 0) sent,
          count(*) filter (where d.day >= v_from) active_days,
          count(*) filter (where d.day >= v_from and d.n >= v_ideal) goal_days,
          max(d.last_at) last_sent_at
        from (select e.day, count(*) n, max(e.created_at) last_at from public.outreach_events e
          where e.seller_id = s.id and e.kind = 'enviado' group by e.day) d
      ) m
      cross join lateral (
        select count(*) filter (where h.hit) reached,
          count(*) filter (where h.hit and h.sent_days[1] < v_from) repeated,
          count(*) filter (where h.status_day >= v_from and h.status in ('respondeu', 'vaivir', 'comprou', 'naoquer')) answered,
          count(*) filter (where h.status_day >= v_from and h.status in ('vaivir', 'comprou')) coming,
          count(*) filter (where h.status_day >= v_from and h.status = 'comprou') bought,
          count(*) filter (where h.status_day >= v_from and h.status = 'naoquer') optout,
          count(*) filter (where h.hit and h.status_day >= v_from and h.status in ('respondeu', 'vaivir', 'comprou', 'naoquer')) reached_answered,
          count(*) filter (where h.hit and h.status_day >= v_from and h.status = 'comprou') reached_bought
        from (select x.*, coalesce(x.sent_days[array_length(x.sent_days, 1)] >= v_from, false) hit from public.outreach_history(s.id) x) h
      ) c
      where exists (select 1 from public.outreach_uploads u where u.seller_id = s.id)
         or exists (select 1 from public.outreach_events e where e.seller_id = s.id)), '[]'::jsonb)
  );
end;
$$;

-- Quadro de acompanhamento: foto, meta, vendas, ritmo dos últimos 28 dias e potencial da planilha.
create or replace function public.outreach_board(p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.outreach_today();
  v_month date := date_trunc('month', v_today)::date;
  v_from date := least(v_today, coalesce(p_from, v_month));
begin
  return jsonb_build_object('month', v_month, 'sellers', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name,
      'started', u.seller_id is not null or exists (select 1 from public.outreach_events e where e.seller_id = s.id),
      'photo', (select image from public.outreach_photos p where p.seller_id = s.id),
      'goal', public.outreach_goal(s.id),
      'month', public.outreach_sales_sum(s.id, v_month),
      'period', public.outreach_sales_sum(s.id, v_from),
      'daily', coalesce((select jsonb_object_agg(d.day, jsonb_build_object('sent', d.sent, 'answered', d.answered)) from (
        select x.day, sum(x.sent) sent, sum(x.answered) answered from (
          select e.day, count(*) sent, 0 answered from public.outreach_events e
          where e.seller_id = s.id and e.kind = 'enviado' and e.day > v_today - 28 group by e.day
          union all
          select h.status_day, 0, count(*) from public.outreach_history(s.id) h
          where h.status in ('respondeu', 'vaivir', 'comprou', 'naoquer') and h.status_day > v_today - 28 group by h.status_day) x
        group by x.day) d), '{}'::jsonb),
      'waiting', (select count(*) from public.outreach_history(s.id) h where h.status = 'avisado'),
      'talking', (select count(*) from public.outreach_history(s.id) h where h.status = 'respondeu'),
      'coming', (select count(*) from public.outreach_history(s.id) h where h.status = 'vaivir'),
      'sheet', case when u.recent_customers is not null then jsonb_build_object(
        'recent_customers', u.recent_customers, 'recent_total', u.recent_total,
        'potential_customers', u.potential_customers, 'potential_total', u.potential_total, 'by_year', coalesce(u.by_year, '{}'::jsonb)) end
    ) order by s.name)
    from public.sellers s
    left join public.outreach_uploads u on u.seller_id = s.id
    where s.active and (s.access_pin_hash is not null or u.seller_id is not null)), '[]'::jsonb));
end;
$$;

create or replace function public.outreach_report(p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then
    raise exception 'Apenas gestor ou administrador vê os clientes das vendedoras.';
  end if;
  return public.outreach_summary() || jsonb_build_object('period', public.outreach_period(p_from), 'board', public.outreach_board(p_from));
end;
$$;

create or replace function public.manager_outreach_report(p_token text, p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.manager_session_name(p_token) is null then return null; end if;
  return public.outreach_summary() || jsonb_build_object('period', public.outreach_period(p_from), 'board', public.outreach_board(p_from));
end;
$$;

-- Metas e fotos: dono (admin/gestor, sem token) ou gerente (com a sessão dela).
create or replace function public.outreach_can_manage(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() in ('admin', 'gestor'), false)
    or (p_token is not null and public.manager_session_name(p_token) is not null)
$$;

create or replace function public.outreach_goal_save(p_token text, p_seller uuid, p_otica numeric, p_joia numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.outreach_can_manage(p_token) then raise exception 'Apenas a gestão define metas.'; end if;
  if not exists (select 1 from public.sellers where id = p_seller and active) then raise exception 'Vendedora não encontrada.'; end if;
  if p_otica < 0 or p_joia < 0 or p_otica > 10000000 or p_joia > 10000000 then raise exception 'Valor da meta inválido.'; end if;
  insert into public.outreach_goals (seller_id, month, otica, joia)
  values (p_seller, date_trunc('month', public.outreach_today())::date, nullif(round(p_otica, 2), 0), nullif(round(p_joia, 2), 0))
  on conflict (seller_id, month) do update set otica = excluded.otica, joia = excluded.joia, updated_at = now();
end;
$$;

create or replace function public.outreach_photo_save(p_token text, p_seller uuid, p_image text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.outreach_can_manage(p_token) then raise exception 'Apenas a gestão troca fotos.'; end if;
  if not exists (select 1 from public.sellers where id = p_seller and active) then raise exception 'Vendedora não encontrada.'; end if;
  if p_image is null then
    delete from public.outreach_photos where seller_id = p_seller;
    return;
  end if;
  if char_length(p_image) > 90000 or p_image !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$' then raise exception 'Foto inválida.'; end if;
  insert into public.outreach_photos (seller_id, image) values (p_seller, p_image)
  on conflict (seller_id) do update set image = excluded.image, updated_at = now();
end;
$$;

create or replace function public.outreach_recent_year_save(p_year integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then raise exception 'Apenas gestor ou administrador muda a campanha.'; end if;
  if p_year is null or p_year < 2020 or p_year > extract(year from public.outreach_today()) then raise exception 'Ano de compra recente inválido.'; end if;
  update public.outreach_settings set recent_year = p_year, updated_at = now() where id = 1;
end;
$$;

revoke all on function public.outreach_settings_json(), public.outreach_goal(uuid), public.outreach_sales_sum(uuid, date), public.outreach_me(uuid),
  public.outreach_period(date), public.outreach_board(date), public.outreach_can_manage(text) from public, anon, authenticated;
revoke all on function public.seller_outreach_me(text, text), public.seller_outreach_sale(text, text, text, text, numeric, numeric),
  public.seller_outreach_sale_delete(text, text, uuid), public.seller_outreach_summary(text, text, jsonb),
  public.outreach_goal_save(text, uuid, numeric, numeric), public.outreach_photo_save(text, uuid, text) from public;
grant execute on function public.seller_outreach_me(text, text), public.seller_outreach_sale(text, text, text, text, numeric, numeric),
  public.seller_outreach_sale_delete(text, text, uuid), public.seller_outreach_summary(text, text, jsonb),
  public.outreach_goal_save(text, uuid, numeric, numeric), public.outreach_photo_save(text, uuid, text) to anon, authenticated;
revoke all on function public.outreach_recent_year_save(integer) from public, anon;
grant execute on function public.outreach_recent_year_save(integer) to authenticated;
