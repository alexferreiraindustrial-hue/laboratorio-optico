-- Metas por semana (segunda a domingo) e registro das mensagens enviadas para a gestão acompanhar.
-- Pedido do dono: a gestão vê o nome do cliente, a hora e o texto de cada mensagem.
--   * guarda só de quem recebeu mensagem, sem telefone, e apaga depois de 30 dias;
--   * a planilha continua só no navegador e a venda continua sem dizer de qual cliente foi.
-- Só acrescenta. A tabela outreach_goals (meta por mês) deixa de ser usada e fica como estava.

create table if not exists public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers (id) on delete cascade,
  contact_key text not null check (contact_key ~ '^[0-9a-f]{64}$'),
  customer text not null check (char_length(customer) between 1 and 120),
  message text not null check (char_length(message) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists outreach_messages_at_idx on public.outreach_messages (created_at desc);

-- Vale até ser trocada: a semana sem linha usa a última meta definida.
create table if not exists public.outreach_week_goals (
  seller_id uuid not null references public.sellers (id) on delete cascade,
  week date not null check (extract(isodow from week) = 1),
  otica numeric(12, 2) check (otica is null or (otica > 0 and otica <= 10000000)),
  joia numeric(12, 2) check (joia is null or (joia > 0 and joia <= 10000000)),
  updated_at timestamptz not null default now(),
  primary key (seller_id, week)
);

alter table public.outreach_messages enable row level security;
alter table public.outreach_week_goals enable row level security;
revoke all on public.outreach_messages, public.outreach_week_goals from public, anon, authenticated;

create or replace function public.outreach_week() returns date
language sql stable security definer set search_path = public as $$
  select date_trunc('week', public.outreach_today())::date
$$;

create or replace function public.outreach_goal_at(p_seller uuid, p_week date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('otica', g.otica, 'joia', g.joia) from public.outreach_week_goals g
    where g.seller_id = p_seller and g.week <= p_week order by g.week desc limit 1), jsonb_build_object('otica', null, 'joia', null))
$$;

create or replace function public.outreach_goal(p_seller uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.outreach_goal_at(p_seller, public.outreach_week())
$$;

create or replace function public.outreach_goal_save(p_token text, p_seller uuid, p_otica numeric, p_joia numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.outreach_can_manage(p_token) then raise exception 'Apenas a gestão define metas.'; end if;
  if not exists (select 1 from public.sellers where id = p_seller and active) then raise exception 'Vendedora não encontrada.'; end if;
  if p_otica < 0 or p_joia < 0 or p_otica > 10000000 or p_joia > 10000000 then raise exception 'Valor da meta inválido.'; end if;
  insert into public.outreach_week_goals (seller_id, week, otica, joia)
  values (p_seller, public.outreach_week(), nullif(round(p_otica, 2), 0), nullif(round(p_joia, 2), 0))
  on conflict (seller_id, week) do update set otica = excluded.otica, joia = excluded.joia, updated_at = now();
end;
$$;

create or replace function public.outreach_sales_between(p_seller uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'count', count(*),
    'otica', coalesce(sum(amount) filter (where kind = 'otica'), 0),
    'joia', coalesce(sum(amount) filter (where kind = 'joia'), 0),
    'compared', coalesce(sum(amount) filter (where previous is not null), 0),
    'previous', coalesce(sum(previous), 0))
  from public.outreach_sales where seller_id = p_seller and day between p_from and p_to
$$;

-- Vendas da vendedora: a semana atual e o mês (a semana pode começar no mês anterior).
create or replace function public.outreach_me(p_seller uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'photo', (select image from public.outreach_photos where seller_id = p_seller),
    'goal', public.outreach_goal(p_seller),
    'week', public.outreach_sales_sum(p_seller, public.outreach_week()),
    'month', public.outreach_sales_sum(p_seller, date_trunc('month', public.outreach_today())::date),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'amount', x.amount, 'previous', x.previous, 'day', x.day) order by x.day desc, x.id)
      from (select * from public.outreach_sales where seller_id = p_seller and day >= least(public.outreach_week(), date_trunc('month', public.outreach_today())::date) order by day desc, id limit 60) x), '[]'::jsonb))
$$;

create or replace function public.seller_outreach_sale_delete(p_token text, p_ip_hash text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_seller uuid := public.outreach_seller(p_token, p_ip_hash);
begin
  delete from public.outreach_sales where id = p_id and seller_id = v_seller
    and day >= least(public.outreach_week(), date_trunc('month', public.outreach_today())::date);
  if not found then raise exception 'Venda não encontrada neste mês.'; end if;
  return public.outreach_me(v_seller);
end;
$$;

-- Registra o envio (mesmas travas de sempre) e guarda nome e texto por 30 dias.
create or replace function public.seller_outreach_sent_message(p_token text, p_ip_hash text, p_phone text, p_customer text, p_message text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_result jsonb := public.seller_outreach_sent(p_token, p_ip_hash, p_phone);
  v_customer text := left(btrim(coalesce(p_customer, '')), 120);
begin
  delete from public.outreach_messages where created_at < now() - interval '30 days';
  insert into public.outreach_messages (seller_id, contact_key, customer, message)
  values (public.outreach_seller(p_token, p_ip_hash), public.outreach_key(p_phone), case when v_customer = '' then 'Cliente' else v_customer end, left(coalesce(p_message, ''), 2000));
  return v_result;
end;
$$;

-- Mensagens para o dono (sem token) ou para a gerente (com a sessão dela). Traz a situação atual do cliente.
create or replace function public.outreach_messages_list(p_token text, p_from date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.outreach_can_manage(p_token) then raise exception 'Apenas a gestão vê as mensagens.'; end if;
  delete from public.outreach_messages where created_at < now() - interval '30 days';
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'seller_id', m.seller_id, 'seller', m.name, 'customer', m.customer, 'message', m.message, 'at', m.created_at,
      'status', coalesce(m.status, 'avisado'), 'status_at', m.status_at) order by m.created_at desc)
    from (
      select x.*, s.name, l.status, l.created_at status_at
      from public.outreach_messages x
      join public.sellers s on s.id = x.seller_id
      left join lateral (select e.status, e.created_at from public.outreach_events e
        where e.seller_id = x.seller_id and e.contact_key = x.contact_key and e.kind = 'status' order by e.created_at desc limit 1) l on true
      where (x.created_at at time zone 'America/Sao_Paulo')::date >= coalesce(p_from, public.outreach_week())
      order by x.created_at desc limit 1500) m), '[]'::jsonb);
end;
$$;

-- Quadro: agora com a semana atual, a semana passada e as metas da semana.
create or replace function public.outreach_board(p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.outreach_today();
  v_week date := public.outreach_week();
  v_month date := date_trunc('month', v_today)::date;
  v_from date := least(v_today, coalesce(p_from, v_month));
begin
  return jsonb_build_object('month', v_month, 'week', v_week, 'sellers', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name,
      'started', u.seller_id is not null or exists (select 1 from public.outreach_events e where e.seller_id = s.id),
      'photo', (select image from public.outreach_photos p where p.seller_id = s.id),
      'goal', public.outreach_goal(s.id),
      'last_goal', public.outreach_goal_at(s.id, v_week - 7),
      'week', public.outreach_sales_sum(s.id, v_week),
      'last_week', public.outreach_sales_between(s.id, v_week - 7, v_week - 1),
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

revoke all on function public.outreach_week(), public.outreach_goal_at(uuid, date), public.outreach_goal(uuid), public.outreach_sales_between(uuid, date, date),
  public.outreach_me(uuid), public.outreach_board(date) from public, anon, authenticated;
revoke all on function public.seller_outreach_sent_message(text, text, text, text, text), public.outreach_messages_list(text, date) from public;
grant execute on function public.seller_outreach_sent_message(text, text, text, text, text), public.outreach_messages_list(text, date) to anon, authenticated;
