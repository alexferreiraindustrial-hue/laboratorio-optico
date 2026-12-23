create table public.grown_dispatches (
 agent_id uuid not null references public.supplier_agents(id),
 ship_day date not null, manifest text not null, supplier_id text not null,
 reference text not null, checked_at timestamptz not null default now(),
 primary key(agent_id,ship_day,supplier_id)
);
alter table public.grown_dispatches enable row level security;
revoke all on public.grown_dispatches from public,anon,authenticated;
create function public.grown_dispatch_import(p_token text,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.supplier_agents; r record;
begin
 a:=public.supplier_agent_auth(p_token);
 if a.provider<>'essilor-grown' or a.paused or not a.auto_sync or a.blocked_until>now()
 or a.account_label is distinct from 'Goldfinger Cruzeiro' or jsonb_array_length(p_rows) not between 0 and 100 then raise exception 'Remessa inválida'; end if;
 if jsonb_array_length(p_rows)=0 then
 return jsonb_build_object('enabled',extract(hour from now() at time zone 'America/Sao_Paulo') between 6 and 21 and not exists(select 1 from public.supplier_sync_limits where provider=a.provider and blocked_until>now()));
 end if;
 for r in select * from jsonb_to_recordset(p_rows) as x(ship_day date,manifest text,supplier_id text,reference text) loop
 if r.ship_day not between (now() at time zone 'America/Sao_Paulo')::date-2 and (now() at time zone 'America/Sao_Paulo')::date
 or r.manifest !~ '^[0-9]{1,25}$' or r.supplier_id !~ '^[0-9]{1,25}$' or length(r.reference)>80 then raise exception 'Pedido inválido'; end if;
 insert into public.grown_dispatches values(a.id,r.ship_day,r.manifest,r.supplier_id,r.reference,now())
 on conflict(agent_id,ship_day,supplier_id) do update set manifest=excluded.manifest,reference=excluded.reference,checked_at=now();
 end loop;
 return jsonb_build_object('received',jsonb_array_length(p_rows));
end;$$;
revoke all on function public.grown_dispatch_import(text,jsonb) from public;
grant execute on function public.grown_dispatch_import(text,jsonb) to anon;
create function public.grown_dispatch_day(p_day date) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or coalesce(public.current_app_role()::text,'') not in ('gestor','admin','montador') then raise exception 'Sem acesso'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('manifest',d.manifest,'id',d.supplier_id,'ref',d.reference,'checked',d.checked_at,
 'matched',exists(select 1 from public.supplier_order_snapshots h join public.service_orders s on s.id=h.order_id
 where h.provider='essilor-grown' and h.data->>'supplier_id'=d.supplier_id and h.data->>'shipment_number'=d.manifest
 and public.supplier_store_matches(s.store_id,a.store_id))) order by d.manifest,d.reference),'[]'::jsonb)
 from public.grown_dispatches d join public.supplier_agents a on a.id=d.agent_id where d.ship_day=p_day);
end;$$;
revoke all on function public.grown_dispatch_day(date) from public,anon;
grant execute on function public.grown_dispatch_day(date) to authenticated;