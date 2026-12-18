-- A gerente (login próprio em /gerente) também consulta o histórico de pedidos antigos. Só leitura, sem valores.
begin;

create or replace function public.manager_search_history(p_token text, p_query text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  q text := left(btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g')), 80);
  d text := regexp_replace(q, '\D', '', 'g');
  numeric boolean;
begin
  if public.manager_session_name(p_token) is null or char_length(q) < 3 then return null; end if;
  numeric := char_length(d) >= 3 and (q ~ '^[\d.\s/-]+$' or (position(' ' in q) = 0 and char_length(d) * 2 >= char_length(q)));
  return coalesce((
    select jsonb_agg(to_jsonb(h) order by (regexp_replace(coalesce(h.os_number, ''), '\D', '', 'g') = d) desc, h.ordered_on desc)
    from (
      select provider, supplier_id, os_number, ordered_on, client_name, lenses
      from public.supplier_history
      where case when numeric then
          os_number = q
          or (char_length(d) >= 4 and regexp_replace(coalesce(os_number, ''), '\D', '', 'g') like '%' || d || '%')
          or supplier_id = d
          or invoice_number ilike replace(replace(q, '%', ''), '_', '') || '%'
        else client_name ilike '%' || replace(replace(q, '%', ''), '_', '') || '%' end
      order by ordered_on desc
      limit 20
    ) h
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.manager_search_history(text, text) from public;
grant execute on function public.manager_search_history(text, text) to anon, authenticated;

commit;
