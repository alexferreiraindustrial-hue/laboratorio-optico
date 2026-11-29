-- Additive only. No UPDATE, DELETE or backfill of existing service orders.
begin;
set local lock_timeout = '5s';

create table if not exists public.supplier_order_snapshots (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.service_orders(id) on delete restrict,
  provider text not null check (provider = 'essilor-grown'),
  query_ref text not null check (length(query_ref) between 1 and 80),
  account text not null check (length(account) between 1 and 2000),
  collected_at timestamptz not null,
  received_at timestamptz not null default now(),
  received_by uuid not null references auth.users(id),
  data jsonb not null,
  unique(order_id, provider, collected_at)
);
create index if not exists supplier_order_snapshots_latest on public.supplier_order_snapshots(order_id,collected_at desc);
alter table public.supplier_order_snapshots enable row level security;
drop policy if exists supplier_snapshots_read on public.supplier_order_snapshots;
create policy supplier_snapshots_read on public.supplier_order_snapshots for select to authenticated
  using (public.current_app_role() in ('admin','gestor','montador','estoquista','consulta')
    and exists(select 1 from public.service_orders o where o.id=order_id));
revoke all on public.supplier_order_snapshots from public, anon, authenticated;
grant select on public.supplier_order_snapshots to authenticated;

-- Validate even direct RPC calls. Never accept a raw page, invoice PDF, price,
-- unknown property or a non-string technical value into the stored JSON.
create or replace function public.assert_supplier_snapshot(p_data jsonb)
returns void language plpgsql set search_path=public as $$
declare v jsonb; k text; e record;
begin
  if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>250000 then
    raise exception 'Resumo do fornecedor inválido ou muito grande.';
  end if;
  for k in select jsonb_object_keys(p_data) loop
    if not(k=any(array['provider','query_ref','account','collected_at','supplier_id','ordered_at_raw','expected_delivery_raw','dispatched_at_raw','invoiced_at_raw','invoice_number','shipment_number','observation','last_stage','prescription','products','history'])) then
      raise exception 'Campo não autorizado no resumo.';
    end if;
  end loop;
  foreach k in array array['provider','query_ref','account','collected_at'] loop
    if jsonb_typeof(p_data->k) is distinct from 'string' or nullif(trim(p_data->>k),'') is null then raise exception 'Identificação da coleta incompleta.'; end if;
  end loop;
  foreach k in array array['supplier_id','ordered_at_raw','expected_delivery_raw','dispatched_at_raw','invoiced_at_raw','invoice_number','shipment_number','observation','last_stage'] loop
    if p_data ? k and jsonb_typeof(p_data->k) not in ('string','null') then raise exception 'Campo técnico inválido.'; end if;
  end loop;
  if jsonb_typeof(p_data->'prescription') is distinct from 'object'
    or jsonb_typeof(p_data->'products') is distinct from 'array'
    or jsonb_typeof(p_data->'history') is distinct from 'array' then raise exception 'Estrutura técnica inválida.'; end if;
  if jsonb_array_length(p_data->'products')>100 or jsonb_array_length(p_data->'history')>1000 then raise exception 'Limite de dados excedido.'; end if;
  for e in select key,value from jsonb_each(p_data->'prescription') loop
    if e.key not in ('OD','OE') or jsonb_typeof(e.value) is distinct from 'object' then raise exception 'Receita inválida.'; end if;
    if exists(select 1 from jsonb_object_keys(e.value) x where x not in ('lens_description','fields'))
      or (e.value ? 'lens_description' and jsonb_typeof(e.value->'lens_description') not in ('string','null'))
      or jsonb_typeof(e.value->'fields') is distinct from 'array' then raise exception 'Campos da receita inválidos.'; end if;
    if jsonb_array_length(e.value->'fields')>30 then raise exception 'Limite da receita excedido.'; end if;
    for v in select value from jsonb_array_elements(e.value->'fields') loop
      if jsonb_typeof(v) is distinct from 'object' then raise exception 'Medida inválida.'; end if;
      if exists(select 1 from jsonb_each(v) x where x.key not in ('label','source_id','value') or jsonb_typeof(x.value) not in ('string','null'))
        or jsonb_typeof(v->'source_id') is distinct from 'string' or jsonb_typeof(v->'label') is distinct from 'string' then raise exception 'Medida inválida.'; end if;
      if (v->>'source_id') !~ ('^(longeEsferico|longeCilindrico|longeEixo|adicao|pertoEsferico|dnp|altura|Base|descentracao)'||e.key||'$') then raise exception 'Medida não autorizada.'; end if;
    end loop;
  end loop;
  for v in select value from jsonb_array_elements(p_data->'products') loop
    if jsonb_typeof(v) is distinct from 'object' then raise exception 'Produto inválido.'; end if;
    if exists(select 1 from jsonb_each(v) x where x.key not in ('code','description','unit','quantity') or jsonb_typeof(x.value) not in ('string','null')) then raise exception 'Campo de produto não autorizado.'; end if;
  end loop;
  for v in select value from jsonb_array_elements(p_data->'history') loop
    if jsonb_typeof(v) is distinct from 'object' then raise exception 'Movimentação inválida.'; end if;
    if exists(select 1 from jsonb_each(v) x where x.key not in ('local','description','date_raw','time_raw','observation') or jsonb_typeof(x.value) not in ('string','null')) then raise exception 'Campo do histórico não autorizado.'; end if;
  end loop;
  if p_data::text ~* '([$€£¥]|\m(BRL|USD|EUR|preços?|precos?|valor(es)?|custos?|descontos?|subtotal|pagamento|boleto|parcelas?|comissão|comissao)\M)' then raise exception 'Conteúdo financeiro proibido.'; end if;
end;
$$;

create or replace function public.receive_supplier_snapshot(p_order_id uuid,p_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare o public.service_orders; lab public.laboratories; v_id uuid; v_collected timestamptz; v_existing jsonb; v_ref text;
begin
  if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor','montador') then raise exception 'Sem permissão para receber dados do fornecedor.'; end if;
  perform public.assert_supplier_snapshot(p_data);
  if p_data->>'provider' is distinct from 'essilor-grown' then raise exception 'Fornecedor não habilitado.'; end if;
  select * into o from public.service_orders where id=p_order_id for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  select * into lab from public.laboratories where id=o.laboratory_id;
  if o.laboratory_id is not null and coalesce(lab.code,'')<>'LAB_A_DEFINIR'
    and coalesce(lab.code,'') not ilike '%essilor%' and coalesce(lab.name,'') not ilike '%essilor%'
    and regexp_replace(lower(coalesce(lab.code,'')||coalesce(lab.name,'')),'[^a-z0-9]','','g') not like '%grownoptical%' then raise exception 'Esta OS pertence a outro laboratório. O cadastro foi preservado.'; end if;
  v_ref:=regexp_replace(trim(coalesce(o.lens_supplier_ref,'')),'\.$','');
  if v_ref<>'' and v_ref is distinct from p_data->>'query_ref' then raise exception 'Ordem de compra diferente da informada na OS.'; end if;
  if exists(select 1 from public.supplier_order_snapshots s where s.order_id=p_order_id and s.provider=p_data->>'provider'
    and (s.query_ref is distinct from p_data->>'query_ref' or regexp_replace(lower(s.account),'[^a-z0-9]','','g') is distinct from regexp_replace(lower(p_data->>'account'),'[^a-z0-9]','','g'))) then
    raise exception 'Já existe outro vínculo externo nesta OS. Confira o pedido antes de alterar o vínculo.';
  end if;
  v_collected:=(p_data->>'collected_at')::timestamptz;
  if v_collected>now()+interval '5 minutes' then raise exception 'Coleta com data futura.'; end if;
  insert into public.supplier_order_snapshots(order_id,provider,query_ref,account,collected_at,received_by,data)
    values(p_order_id,p_data->>'provider',p_data->>'query_ref',p_data->>'account',v_collected,auth.uid(),p_data)
    on conflict(order_id,provider,collected_at) do nothing returning id into v_id;
  if v_id is null then
    select id,data into v_id,v_existing from public.supplier_order_snapshots where order_id=p_order_id and provider=p_data->>'provider' and collected_at=v_collected;
    if v_existing is distinct from p_data then raise exception 'Coleta duplicada com conteúdo divergente.'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.assert_supplier_snapshot(jsonb) from public,anon,authenticated;
revoke all on function public.receive_supplier_snapshot(uuid,jsonb) from public,anon;
grant execute on function public.receive_supplier_snapshot(uuid,jsonb) to authenticated;
commit;
