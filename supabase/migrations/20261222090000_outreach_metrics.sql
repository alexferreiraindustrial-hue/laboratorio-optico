-- Clientes das vendedoras: histórico de envios por cliente e métricas por período.
-- Continua sem guardar nenhum dado de cliente: só usa os eventos que já existem
-- (código embaralhado do celular, dia e situação). Não cria nem altera tabelas.

-- Histórico de cada cliente de uma vendedora: situação atual, quando mudou e os dias em que recebeu mensagem.
create or replace function public.outreach_history(p_seller uuid)
returns table (contact_key text, status text, status_day date, sent_days date[])
language sql stable security definer set search_path = public as $$
  select k.contact_key,
    coalesce(s.status, 'avisado'),
    s.day,
    coalesce((select array_agg(distinct e.day order by e.day) from public.outreach_events e
      where e.seller_id = p_seller and e.contact_key = k.contact_key and e.kind = 'enviado'), '{}')
  from (select distinct e.contact_key from public.outreach_events e where e.seller_id = p_seller) k
  left join lateral (
    select x.status, x.day from public.outreach_events x
    where x.seller_id = p_seller and x.contact_key = k.contact_key and x.kind = 'status'
    order by x.created_at desc limit 1
  ) s on true
$$;

-- Estado da vendedora: agora cada telefone traz também as datas de envio e o dia da situação.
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
      with phones as (
        select p.phone, public.outreach_key(p.phone) as contact_key
        from (select distinct phone from unnest(coalesce(p_phones, '{}')) phone where phone ~ '^55[0-9]{10,11}$') p
      )
      select jsonb_object_agg(p.phone, jsonb_build_object(
        'status', h.status,
        'status_day', h.status_day,
        'last_sent', h.sent_days[array_length(h.sent_days, 1)],
        'sent_days', to_jsonb(h.sent_days[greatest(1, coalesce(array_length(h.sent_days, 1), 0) - 9):])))
      from phones p
      join public.outreach_history(v_seller) h on h.contact_key = p.contact_key), '{}'::jsonb)
  );
end;
$$;

-- Métricas de cada vendedora a partir de p_from (até hoje). Só números.
create or replace function public.outreach_period(p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.outreach_today();
  v_from date := least(v_today, greatest(coalesce(p_from, date_trunc('month', v_today)::date), v_today - 400));
  v_ideal integer := (select daily_ideal from public.outreach_settings where id = 1);
begin
  return jsonb_build_object(
    'from', v_from,
    'to', v_today,
    'days', v_today - v_from + 1,
    'sellers', coalesce((
      select jsonb_agg(row order by row->>'name') from (
        select jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'sent', (select count(*) from public.outreach_events e where e.seller_id = s.id and e.kind = 'enviado' and e.day >= v_from),
          'reached', (select count(distinct e.contact_key) from public.outreach_events e where e.seller_id = s.id and e.kind = 'enviado' and e.day >= v_from),
          'repeated', (select count(distinct e.contact_key) from public.outreach_events e where e.seller_id = s.id and e.kind = 'enviado' and e.day >= v_from
            and exists (select 1 from public.outreach_events b where b.seller_id = s.id and b.contact_key = e.contact_key and b.kind = 'enviado' and b.day < v_from)),
          'active_days', (select count(distinct e.day) from public.outreach_events e where e.seller_id = s.id and e.kind = 'enviado' and e.day >= v_from),
          'goal_days', (select count(*) from (select e.day from public.outreach_events e where e.seller_id = s.id and e.kind = 'enviado' and e.day >= v_from
            group by e.day having count(*) >= v_ideal) g),
          'answered', (select count(distinct e.contact_key) from public.outreach_events e where e.seller_id = s.id and e.kind = 'status' and e.day >= v_from and e.status in ('respondeu', 'vaivir', 'comprou')),
          'coming', (select count(distinct e.contact_key) from public.outreach_events e where e.seller_id = s.id and e.kind = 'status' and e.day >= v_from and e.status in ('vaivir', 'comprou')),
          'bought', (select count(distinct e.contact_key) from public.outreach_events e where e.seller_id = s.id and e.kind = 'status' and e.day >= v_from and e.status = 'comprou'),
          'optout', (select count(distinct e.contact_key) from public.outreach_events e where e.seller_id = s.id and e.kind = 'status' and e.day >= v_from and e.status = 'naoquer'),
          'last_sent_at', (select max(e.created_at) from public.outreach_events e where e.seller_id = s.id and e.kind = 'enviado'),
          'sheet_at', (select u.updated_at from public.outreach_uploads u where u.seller_id = s.id)
        ) as row
        from public.sellers s
        where exists (select 1 from public.outreach_uploads u where u.seller_id = s.id)
           or exists (select 1 from public.outreach_events e where e.seller_id = s.id)
      ) t), '[]'::jsonb)
  );
end;
$$;

-- Dono (admin/gestor): resumo geral + métricas do período.
create or replace function public.outreach_report(p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then
    raise exception 'Apenas gestor ou administrador vê os clientes das vendedoras.';
  end if;
  return public.outreach_summary() || jsonb_build_object('period', public.outreach_period(p_from));
end;
$$;

-- Gerente: o mesmo, só consulta.
create or replace function public.manager_outreach_report(p_token text, p_from date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.manager_session_name(p_token) is null then return null; end if;
  return public.outreach_summary() || jsonb_build_object('period', public.outreach_period(p_from));
end;
$$;

revoke all on function public.outreach_history(uuid), public.outreach_period(date) from public, anon, authenticated;
grant execute on function public.outreach_report(date) to authenticated;
revoke all on function public.outreach_report(date) from public, anon;
revoke all on function public.manager_outreach_report(text, date) from public;
grant execute on function public.manager_outreach_report(text, date) to anon, authenticated;
