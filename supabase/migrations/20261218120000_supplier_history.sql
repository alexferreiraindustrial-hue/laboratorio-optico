-- Histórico de pedidos antigos dos fornecedores (Grown e Zeiss), só para consulta e garantia.
-- Fica numa tabela própria: não cria nem altera OS, então não entra em painel, meta, atraso ou contagem.
-- Nunca guarda valor, preço ou custo.
begin;
set local lock_timeout = '5s';

create table if not exists public.supplier_history (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('essilor-grown', 'zeiss')),
  supplier_id text not null check (char_length(supplier_id) between 1 and 40),
  os_number text check (os_number is null or char_length(os_number) between 1 and 40),
  account text check (account is null or char_length(account) <= 80),
  ordered_on date not null,
  client_name text check (client_name is null or char_length(client_name) <= 200),
  doctor text check (doctor is null or char_length(doctor) <= 200),
  lenses text not null default '' check (char_length(lenses) <= 1000),
  invoice_number text check (invoice_number is null or char_length(invoice_number) <= 40),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 60000),
  imported_at timestamptz not null default now(),
  imported_by uuid references auth.users(id),
  unique (provider, supplier_id)
);
create index if not exists supplier_history_os on public.supplier_history (os_number);
create index if not exists supplier_history_invoice on public.supplier_history (invoice_number);
create index if not exists supplier_history_client on public.supplier_history (lower(client_name));
create index if not exists supplier_history_date on public.supplier_history (ordered_on desc);

alter table public.supplier_history enable row level security;
drop policy if exists supplier_history_read on public.supplier_history;
create policy supplier_history_read on public.supplier_history for select to authenticated
  using (public.current_app_role() in ('admin', 'gestor', 'montador', 'estoquista', 'consulta'));
revoke all on public.supplier_history from public, anon, authenticated;
grant select on public.supplier_history to authenticated;

-- Recebe até 300 pedidos por vez. Mesmo pedido do fornecedor: atualiza, não duplica.
create or replace function public.import_supplier_history(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare r jsonb; n integer := 0;
begin
  if auth.uid() is null or coalesce(public.current_app_role(), '') not in ('admin', 'gestor') then
    raise exception 'Sem permissão para importar o histórico.';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 300 then
    raise exception 'Envie no máximo 300 pedidos por vez.';
  end if;
  if p_rows::text ~* '([$€£¥]|\m(BRL|preços?|precos?|valor(es)?|custos?|descontos?|subtotal|boleto|parcelas?|comissão|comissao)\M)' then
    raise exception 'O histórico não pode ter valores.';
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    if coalesce(r->>'provider', '') not in ('essilor-grown', 'zeiss') or nullif(btrim(r->>'supplier_id'), '') is null
      or (r->>'ordered_on') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Pedido sem fornecedor, número ou data.';
    end if;
    insert into public.supplier_history (provider, supplier_id, os_number, account, ordered_on, client_name, doctor, lenses, invoice_number, data, imported_by)
    values (r->>'provider', btrim(r->>'supplier_id'), nullif(btrim(r->>'os_number'), ''), nullif(btrim(r->>'account'), ''), (r->>'ordered_on')::date,
      nullif(btrim(r->>'client_name'), ''), nullif(btrim(r->>'doctor'), ''), coalesce(r->>'lenses', ''), nullif(btrim(r->>'invoice_number'), ''),
      coalesce(r->'data', '{}'::jsonb), auth.uid())
    on conflict (provider, supplier_id) do update set os_number = excluded.os_number, account = excluded.account, ordered_on = excluded.ordered_on,
      client_name = excluded.client_name, doctor = excluded.doctor, lenses = excluded.lenses, invoice_number = excluded.invoice_number,
      data = excluded.data, imported_at = now(), imported_by = auth.uid();
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.import_supplier_history(jsonb) from public, anon;
grant execute on function public.import_supplier_history(jsonb) to authenticated;

commit;
