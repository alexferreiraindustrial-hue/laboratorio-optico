begin;
set local lock_timeout = '5s';

alter table public.supplier_order_snapshots
  drop constraint supplier_order_snapshots_provider_check,
  add constraint supplier_order_snapshots_provider_check check (provider in ('essilor-grown','zeiss'));

create or replace function public.receive_supplier_snapshot_core(p_order_id uuid,p_data jsonb,p_received_by uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare o public.service_orders; lab public.laboratories; v_id uuid; v_collected timestamptz; v_existing jsonb; v_ref text;
begin
  if p_received_by is null or not exists(select 1 from public.profiles where id=p_received_by and active and role in ('admin','gestor','montador')) then raise exception 'Sem permissão para receber dados do fornecedor.'; end if;
  perform public.assert_supplier_snapshot(p_data);
  if p_data->>'provider' not in ('essilor-grown','zeiss') then raise exception 'Fornecedor não habilitado.'; end if;
  select * into o from public.service_orders where id=p_order_id for update;
  if not found then raise exception 'OS não encontrada.'; end if;
  select * into lab from public.laboratories where id=o.laboratory_id;
  if p_data->>'provider' = 'zeiss' then
    if o.laboratory_id is null or lower(coalesce(lab.code,'')||' '||coalesce(lab.name,'')) not like '%zeiss%' then
      raise exception 'Esta OS precisa estar vinculada ao laboratório ZEISS.';
    end if;
    v_ref := upper(public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref));
    if v_ref is null or v_ref !~ '^[A-Z0-9-]{1,40}$' or v_ref is distinct from p_data->>'query_ref'
       or coalesce(p_data->>'supplier_id','') !~ '^[0-9]{1,40}$' then
      raise exception 'ID do pedido ou referência ZEISS incompatível com esta OS.';
    end if;
  elsif o.laboratory_id is not null and coalesce(lab.code,'')<>'LAB_A_DEFINIR'
    and coalesce(lab.code,'') not ilike '%essilor%' and coalesce(lab.name,'') not ilike '%essilor%'
    and regexp_replace(lower(coalesce(lab.code,'')||coalesce(lab.name,'')),'[^a-z0-9]','','g') not like '%grownoptical%' then raise exception 'Esta OS pertence a outro laboratório. O cadastro foi preservado.'; end if;
  v_ref:=regexp_replace(trim(coalesce(o.lens_supplier_ref,'')),'\.$','');
  if p_data->>'provider' = 'essilor-grown' and v_ref<>'' and v_ref is distinct from p_data->>'query_ref' then raise exception 'Ordem de compra diferente da informada na OS.'; end if;
  if exists(select 1 from public.supplier_order_snapshots s where s.order_id=p_order_id and s.provider=p_data->>'provider'
    and (s.query_ref is distinct from p_data->>'query_ref' or regexp_replace(lower(s.account),'[^a-z0-9]','','g') is distinct from regexp_replace(lower(p_data->>'account'),'[^a-z0-9]','','g'))) then
    raise exception 'Já existe outro vínculo externo nesta OS. Confira o pedido antes de alterar o vínculo.';
  end if;
  v_collected:=(p_data->>'collected_at')::timestamptz;
  if v_collected>now()+interval '5 minutes' then raise exception 'Coleta com data futura.'; end if;
  insert into public.supplier_order_snapshots(order_id,provider,query_ref,account,collected_at,received_by,data)
    values(p_order_id,p_data->>'provider',p_data->>'query_ref',p_data->>'account',v_collected,p_received_by,p_data)
    on conflict(order_id,provider,collected_at) do nothing returning id into v_id;
  if v_id is null then
    select id,data into v_id,v_existing from public.supplier_order_snapshots where order_id=p_order_id and provider=p_data->>'provider' and collected_at=v_collected;
    if v_existing is distinct from p_data then raise exception 'Coleta duplicada com conteúdo divergente.'; end if;
  end if;
  return v_id;
end;
$$;
commit;
