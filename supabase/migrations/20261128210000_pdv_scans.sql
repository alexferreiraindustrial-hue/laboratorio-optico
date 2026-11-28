-- Cupom do turno salvo no sistema: cada bipe do PDV fica registrado (quem, quando, OS, ação, resultado).
-- Aparece igual em qualquer aparelho e dá para consultar dias anteriores.
-- Aditiva: só cria uma tabela nova. Não altera OS, colunas nem histórico existentes.
begin;
set local lock_timeout = '5s';

create table if not exists public.pdv_scans (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references public.profiles(id),
  user_name text,
  order_id uuid references public.service_orders(id),
  action text not null check (length(action) <= 40),
  result text not null check (result in ('ok', 'repetido', 'confere', 'corrigida', 'recusado')),
  title text check (length(title) <= 80),
  client text check (length(client) <= 200),
  detail text check (length(detail) <= 500)
);
create index if not exists pdv_scans_created_at on public.pdv_scans (created_at desc);

alter table public.pdv_scans enable row level security;
drop policy if exists pdv_scans_read on public.pdv_scans;
create policy pdv_scans_read on public.pdv_scans for select to authenticated
  using (public.current_app_role() is not null);
drop policy if exists pdv_scans_insert on public.pdv_scans;
create policy pdv_scans_insert on public.pdv_scans for insert to authenticated
  with check (user_id = auth.uid() and public.current_app_role() in ('admin', 'gestor', 'montador', 'estoquista'));
revoke all on public.pdv_scans from anon, authenticated;
grant select, insert on public.pdv_scans to authenticated;

commit;
