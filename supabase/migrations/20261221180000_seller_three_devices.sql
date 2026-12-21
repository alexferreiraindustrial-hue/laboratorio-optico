-- Cada vendedora pode ficar conectada em até 3 aparelhos (ex.: computador da loja e celular).
-- Ao entrar num 4º, só o acesso mais antigo é encerrado. Antes, entrar derrubava todos os outros.

create or replace function public.seller_app_login(p_login text, p_pin text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller public.sellers;
  v_token text;
  v_hash text;
  v_code text;
begin
  if p_ip_hash is not null and length(p_ip_hash) >= 8 then
    perform public.portal_rate_hit('seller-login:' || p_ip_hash, 20, interval '10 minutes');
  end if;
  if p_pin is null or char_length(p_pin) < 4 or octet_length(p_pin) > 64 or btrim(p_pin) = '' then
    raise exception 'Código ou senha inválidos.';
  end if;
  v_code := lower(btrim(coalesce(p_login, '')));
  if v_code ~ '^v?[0-9]{1,3}$' then
    v_code := regexp_replace(v_code, '^v', '');
    select * into v_seller from public.sellers where quick_code = v_code::int and active limit 1;
  elsif position('@' in v_code)>0 then
    select * into v_seller from public.sellers where lower(coalesce(email, '')) = v_code and active limit 1;
  else
    if (select count(*) from public.sellers where lower(btrim(name))=v_code and active)<>1 then
      raise exception 'Código ou senha inválidos.';
    end if;
    select * into v_seller from public.sellers where lower(btrim(name))=v_code and active;
  end if;
  if not found or v_seller.access_pin_hash is null then
    raise exception 'Código ou senha inválidos.';
  end if;
  if v_seller.access_pin_hash <> extensions.crypt(p_pin, v_seller.access_pin_hash) then
    raise exception 'Código ou senha inválidos.';
  end if;

  -- Mantém os 2 acessos mais recentes; com o novo, ficam 3 aparelhos.
  update public.portal_credentials
  set revoked_at = now()
  where id in (
    select id from public.portal_credentials
    where seller_id = v_seller.id and access_kind = 'app' and revoked_at is null
    order by created_at desc, id desc
    offset 2
  );

  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  insert into public.portal_credentials (
    subject_type, seller_id, token_hash, token_prefix, access_kind
  ) values (
    'seller', v_seller.id, v_hash, left(v_token, 6), 'app'
  );

  return jsonb_build_object(
    'token', v_token,
    'kind', 'vendedor',
    'name', v_seller.name,
    'login', 'v' || v_seller.quick_code::text
  );
end;
$$;
