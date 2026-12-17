-- Acesso da gerente: consulta de todas as vendedoras, somente leitura.
-- Tabelas e funções novas; nenhum dado nem acesso existente é alterado.
begin;

create table if not exists public.manager_access (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  login text not null unique check (login ~ '^[a-z0-9._-]{3,40}$'),
  password_hash text not null,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create table if not exists public.manager_sessions (
  token_hash text primary key,
  manager_id uuid not null references public.manager_access(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists manager_sessions_manager_idx on public.manager_sessions(manager_id);
-- Sem políticas: só as funções abaixo leem ou gravam aqui.
alter table public.manager_access enable row level security;
alter table public.manager_sessions enable row level security;
revoke all on public.manager_access, public.manager_sessions from public, anon, authenticated;

-- Cria o acesso ou troca a senha. Trocar a senha encerra as sessões abertas.
create or replace function public.save_manager_access(p_name text, p_login text, p_password text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then raise exception 'Apenas administrador ou gestor cria o acesso da gerente.'; end if;
  if p_password is null or char_length(p_password) < 8 or octet_length(p_password) > 64 or btrim(p_password) = '' then raise exception 'Use uma senha de 8 a 64 caracteres.'; end if;
  insert into public.manager_access (name, login, password_hash, created_by)
  values (btrim(p_name), lower(btrim(p_login)), extensions.crypt(p_password, extensions.gen_salt('bf')), auth.uid())
  on conflict (login) do update set name = excluded.name, password_hash = excluded.password_hash, active = true
  returning id into v_id;
  delete from public.manager_sessions where manager_id = v_id;
end;
$$;

create or replace function public.set_manager_access_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then raise exception 'Apenas administrador ou gestor altera o acesso da gerente.'; end if;
  update public.manager_access set active = p_active where id = p_id;
  if not found then raise exception 'Acesso não encontrado.'; end if;
  if not p_active then delete from public.manager_sessions where manager_id = p_id; end if;
end;
$$;

create or replace function public.list_manager_access() returns table (id uuid, name text, login text, active boolean, last_login_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then return; end if;
  return query select m.id, m.name, m.login, m.active, m.last_login_at from public.manager_access m order by m.name;
end;
$$;

-- Senha errada devolve ok=false em vez de erro: um erro desfaria a contagem de tentativas.
create or replace function public.manager_login(p_login text, p_password text, p_ip_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_login text := left(lower(btrim(coalesce(p_login, ''))), 40);
  v_row public.manager_access;
  v_token text;
begin
  perform public.portal_rate_hit('manager-login-ip:' || left(coalesce(p_ip_hash, ''), 64), 20, interval '10 minutes');
  select * into v_row from public.manager_access where login = v_login and active;
  if not found then return jsonb_build_object('ok', false); end if;
  perform public.portal_rate_hit('manager-login:' || v_row.id::text, 20, interval '10 minutes');
  if p_password is null or octet_length(p_password) > 64 or v_row.password_hash <> extensions.crypt(p_password, v_row.password_hash) then
    return jsonb_build_object('ok', false);
  end if;
  delete from public.manager_sessions where expires_at < now();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.manager_sessions (token_hash, manager_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_row.id, now() + interval '7 days');
  update public.manager_access set last_login_at = now() where id = v_row.id;
  return jsonb_build_object('ok', true, 'token', v_token);
end;
$$;

create or replace function public.manager_logout(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from public.manager_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

create or replace function public.manager_session_name(p_token text) returns text
language sql stable security definer set search_path = public as $$
  select m.name from public.manager_sessions s join public.manager_access m on m.id = s.manager_id and m.active
  where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and s.expires_at > now();
$$;

-- Todas as OS em aberto e as entregues nos últimos 30 dias. OS em off e canceladas ficam fora.
create or replace function public.manager_overview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_name text := public.manager_session_name(p_token);
begin
  if v_name is null then return null; end if;
  return jsonb_build_object(
    'name', v_name,
    'sellers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name) from public.sellers s where s.active), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'number', o.number, 'client_name', o.client_name, 'external_order_id', o.external_order_id,
      'seller_id', o.seller_id, 'seller_name', s.name, 'store_name', st.trade_name,
      'entered_at', o.entered_at, 'due_at', o.due_at, 'status', o.status, 'priority', o.priority,
      'late', o.due_at is not null and o.due_at < now() and o.status <> 'entregue',
      'frame_state', o.frame_state, 'lens_arrived_at', o.lens_arrived_at, 'lens_expected_at', o.lens_expected_at,
      'supplier_ref', coalesce(nullif(o.lens_supplier_ref, ''), snap.ref),
      'medical_review_required', coalesce(o.medical_review_required, false), 'medical_review_approved_at', o.medical_review_approved_at,
      'assistance_kind', o.assistance_kind, 'followup_reason', o.followup_reason, 'followup_note', o.followup_note, 'followup_since', o.followup_since,
      'delivered_at', done.at
    ) order by o.due_at nulls last, o.entered_at)
    from public.service_orders o
    left join public.sellers s on s.id = o.seller_id
    left join public.stores st on st.id = o.store_id
    left join lateral (select max(h.created_at) as at from public.order_status_history h where h.order_id = o.id and h.to_status = 'entregue') done on o.status = 'entregue'
    left join lateral (select nullif(x.data->>'supplier_id', '') as ref from public.supplier_order_snapshots x where x.order_id = o.id order by x.collected_at desc limit 1) snap on true
    where o.audit_off_at is null and (o.status not in ('entregue', 'cancelado') or (o.status = 'entregue' and done.at > now() - interval '30 days'))), '[]'::jsonb));
end;
$$;

create or replace function public.manager_order_detail(p_token text, p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if public.manager_session_name(p_token) is null then return null; end if;
  return (select jsonb_build_object(
    'id', o.id, 'number', o.number, 'client_name', o.client_name, 'external_order_id', o.external_order_id,
    'seller_name', s.name, 'store_name', st.trade_name, 'entered_at', o.entered_at, 'due_at', o.due_at, 'status', o.status,
    'service_description', o.service_description,
    'late', o.due_at is not null and o.due_at < now() and o.status not in ('entregue', 'cancelado'),
    'laboratory_name', l.name, 'lens_supplier_ref', o.lens_supplier_ref, 'lens_expected_at', o.lens_expected_at, 'lens_arrived_at', o.lens_arrived_at,
    'frame_state', o.frame_state, 'medical_review_required', coalesce(o.medical_review_required, false), 'medical_review_approved_at', o.medical_review_approved_at,
    'assistance_kind', o.assistance_kind, 'assistance_origin_number', (select x.number from public.service_orders x where x.id = o.assistance_origin_order_id),
    'followup_reason', o.followup_reason, 'followup_note', o.followup_note, 'followup_since', o.followup_since,
    'supplier', public.portal_supplier_summary(o.id),
    'history', coalesce((select jsonb_agg(jsonb_build_object('from_status', h.from_status, 'to_status', h.to_status, 'created_at', h.created_at) order by h.created_at) from public.order_status_history h where h.order_id = o.id), '[]'::jsonb),
    'messages', '[]'::jsonb)
  from public.service_orders o
  left join public.sellers s on s.id = o.seller_id
  left join public.stores st on st.id = o.store_id
  left join public.laboratories l on l.id = o.laboratory_id
  where o.id = p_order_id and o.audit_off_at is null);
end;
$$;

revoke all on function public.save_manager_access(text, text, text), public.set_manager_access_active(uuid, boolean), public.list_manager_access(),
  public.manager_login(text, text, text), public.manager_logout(text), public.manager_session_name(text), public.manager_overview(text), public.manager_order_detail(text, uuid)
  from public, anon, authenticated;
grant execute on function public.save_manager_access(text, text, text), public.set_manager_access_active(uuid, boolean), public.list_manager_access() to authenticated;
grant execute on function public.manager_login(text, text, text), public.manager_logout(text), public.manager_overview(text), public.manager_order_detail(text, uuid) to anon, authenticated;

commit;
