begin;

create or replace function public.supplier_provider_order_eligible(p_id uuid,p_store uuid,p_provider text,p_ref text default null)
returns boolean language sql stable security definer set search_path=public as $$
 select case p_provider when 'essilor-grown' then public.supplier_order_eligible(p_id,p_store,p_ref)
 when 'zeiss' then exists(
  select 1 from public.service_orders o join public.laboratories l on l.id=o.laboratory_id
  join public.stores s on s.id=o.store_id and s.active
  where o.id=p_id and o.store_id=p_store and o.status='aguardando_lentes'
  and o.lens_arrived_at is null and to_jsonb(o)->>'audit_off_at' is null
  and lower(coalesce(l.code,'')||' '||coalesce(l.name,'')) like '%zeiss%'
  and upper(public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref)) ~ '^[A-Z0-9-]{1,40}$'
  and (p_ref is null or upper(public.supplier_order_reference(o.number,o.external_order_id,o.lens_supplier_ref))=p_ref))
 else false end
$$;

commit;
