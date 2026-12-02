alter table public.service_orders
  add column assistance_reference text
  check (assistance_reference is null or char_length(assistance_reference) between 1 and 80);

create function public.create_assistance_with_reference(
  p_original_number text,
  p_kind text,
  p_description text,
  p_due_at timestamptz,
  p_needs_lenses boolean,
  p_medical_required boolean,
  p_reference text
)
returns public.service_orders
language plpgsql security definer set search_path = public
as $$
declare
  assistance public.service_orders;
  reference text := nullif(trim(p_reference), '');
begin
  if char_length(reference) > 80 then
    raise exception 'O ID da assistência deve ter até 80 caracteres.';
  end if;

  select * into assistance
  from public.create_assistance_order(
    p_original_number, p_kind, p_description, p_due_at, p_needs_lenses, p_medical_required
  );

  if reference is not null then
    update public.service_orders
    set assistance_reference = reference
    where id = assistance.id
    returning * into assistance;
  end if;
  return assistance;
end;
$$;

revoke all on function public.create_assistance_with_reference(text,text,text,timestamptz,boolean,boolean,text) from public, anon;
grant execute on function public.create_assistance_with_reference(text,text,text,timestamptz,boolean,boolean,text) to authenticated;

