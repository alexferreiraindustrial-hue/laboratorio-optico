-- Dados do laboratório na OS: número do pedido no laboratório, nota fiscal e médico.
-- O robô (consulta) e o histórico importado completam só o que está VAZIO. Nada já digitado é trocado,
-- exceto o nome provisório ("OS 488071") ou o nome que é só o começo do nome do laboratório ("Murilo" → "Murilo Giglio").
-- Nome diferente não muda sozinho: aparece na OS para alguém aprovar. Nunca guarda valor, preço ou custo.
-- Não mexe em lens_supplier_ref (é o número que o robô usa para pesquisar) nem nos graus digitados pela loja.
begin;
set local lock_timeout = '5s';

alter table public.service_orders add column if not exists lab_order_id text check (lab_order_id is null or char_length(lab_order_id) <= 40);
alter table public.service_orders add column if not exists lab_invoice_number text check (lab_invoice_number is null or char_length(lab_invoice_number) <= 40);
alter table public.service_orders add column if not exists doctor_name text check (doctor_name is null or char_length(doctor_name) <= 120);

-- "MURILO GIGLIO DE SOUZA" → "Murilo Giglio de Souza".
create or replace function public.lab_person_name(p text) returns text language sql immutable as $$
 select nullif(btrim(regexp_replace(regexp_replace(' ' || initcap(lower(btrim(regexp_replace(coalesce(p,''),'\s+',' ','g')))) || ' ',
  ' D(a|e|o|as|os)(?= )', ' d\1', 'g'), ' E(?= )', ' e', 'g')), '')
$$;
create or replace function public.lab_name_key(p text) returns text language sql immutable as $$
 select btrim(regexp_replace(upper(translate(coalesce(p,''),'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),'[^A-Z ]+',' ','g'))
$$;
-- Devolve o nome do laboratório quando ele só COMPLETA o da OS; senão null.
create or replace function public.lab_name_completion(p_current text, p_lab text) returns text language plpgsql immutable as $$
declare cur text[]; lab text[]; i int;
begin
 if public.lab_person_name(p_lab) is null then return null; end if;
 if coalesce(btrim(p_current),'') = '' or btrim(p_current) ~* '^OS[\s:#-]*[0-9]' then return public.lab_person_name(p_lab); end if;
 if public.lab_name_key(p_current) !~ '[A-Z]' then return public.lab_person_name(p_lab); end if;
 cur := regexp_split_to_array(regexp_replace(public.lab_name_key(p_current),'\s+',' ','g'),' ');
 lab := regexp_split_to_array(regexp_replace(public.lab_name_key(p_lab),'\s+',' ','g'),' ');
 if array_length(lab,1) <= array_length(cur,1) then return null; end if;
 for i in 1..array_length(cur,1) loop
  if cur[i] is distinct from lab[i] then return null; end if;
 end loop;
 -- Mantém o que já está escrito (com acento) e acrescenta o resto do nome do laboratório.
 return btrim(regexp_replace(p_current,'\s+',' ','g')) || ' ' || public.lab_person_name(array_to_string(lab[array_length(cur,1)+1:], ' '));
end $$;

-- Pedido do histórico que é desta OS: mesmo número e data perto da entrada (evita OS antigas com o mesmo número).
create or replace function public.order_lab_history(p_order_id uuid) returns public.supplier_history
language sql stable security definer set search_path = public as $$
 select h.* from public.service_orders o join public.supplier_history h
  on h.os_number in (o.number, nullif(btrim(o.external_order_id),''))
  and h.ordered_on between (o.entered_at at time zone 'America/Sao_Paulo')::date - 45 and (o.entered_at at time zone 'America/Sao_Paulo')::date + 45
 where o.id = p_order_id order by h.ordered_on desc, h.imported_at desc limit 1
$$;

create or replace function public.fill_order_from_lab(p_order_id uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare o public.service_orders; s jsonb; h public.supplier_history; done text[] := '{}';
 v_order text; v_nf text; v_doc text; v_name text;
begin
 select * into o from public.service_orders where id = p_order_id;
 if not found or o.status = 'cancelado' then return done; end if;
 select data into s from public.supplier_order_snapshots where order_id = o.id order by collected_at desc limit 1;
 h := public.order_lab_history(o.id);
 v_order := coalesce(nullif(btrim(o.lab_order_id),''), nullif(btrim(s->>'supplier_id'),''), nullif(btrim(h.supplier_id),''));
 v_nf := coalesce(nullif(btrim(o.lab_invoice_number),''), nullif(btrim(s->>'invoice_number'),''), nullif(btrim(h.invoice_number),''));
 v_doc := coalesce(nullif(btrim(o.doctor_name),''), public.lab_person_name(h.doctor));
 v_name := public.lab_name_completion(o.client_name, h.client_name);
 if v_order is not null and v_order is distinct from o.lab_order_id then done := done || ('pedido ' || v_order); end if;
 if v_nf is not null and v_nf is distinct from o.lab_invoice_number then done := done || ('nota ' || v_nf); end if;
 if v_doc is not null and v_doc is distinct from o.doctor_name then done := done || ('médico ' || v_doc); end if;
 if v_name is not null and v_name is distinct from o.client_name then done := done || ('nome ' || v_name); end if;
 if cardinality(done) = 0 then return done; end if;
 begin
  update public.service_orders set lab_order_id = left(v_order, 40), lab_invoice_number = left(v_nf, 40),
   doctor_name = left(v_doc, 120), client_name = coalesce(v_name, client_name) where id = o.id;
  insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
  values (o.id, o.status, o.status, left('Dados do laboratório: ' || array_to_string(done, ' · '), 500), auth.uid());
 exception when others then
  raise warning 'Dados do laboratório não aplicados na OS %: %', o.number, sqlerrm;
  return '{}';
 end;
 return done;
end $$;
revoke all on function public.fill_order_from_lab(uuid) from public, anon, authenticated;
revoke all on function public.order_lab_history(uuid) from public, anon;
grant execute on function public.order_lab_history(uuid) to authenticated;

create or replace function public.fill_order_from_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.fill_order_from_lab(new.order_id); return new; end $$;
drop trigger if exists supplier_snapshot_fill on public.supplier_order_snapshots;
create trigger supplier_snapshot_fill after insert on public.supplier_order_snapshots
 for each row execute function public.fill_order_from_snapshot();

create or replace function public.fill_orders_from_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
 if new.os_number is null then return new; end if;
 for r in select id from public.service_orders where number = new.os_number or external_order_id = new.os_number loop
  perform public.fill_order_from_lab(r.id);
 end loop;
 return new;
end $$;
drop trigger if exists supplier_history_fill on public.supplier_history;
create trigger supplier_history_fill after insert or update on public.supplier_history
 for each row execute function public.fill_orders_from_history();

-- Médico da receita, digitado na OS.
create or replace function public.set_order_doctor(p_order_id uuid, p_doctor text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.service_orders; v text := nullif(left(btrim(regexp_replace(coalesce(p_doctor,''),'\s+',' ','g')),120),'');
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor','montador','estoquista') then
  raise exception 'Seu acesso não altera a OS.';
 end if;
 select * into o from public.service_orders where id = p_order_id for update;
 if not found then raise exception 'OS não encontrada.'; end if;
 if v is not distinct from o.doctor_name then return; end if;
 update public.service_orders set doctor_name = v where id = o.id;
 insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
 values (o.id, o.status, o.status, coalesce('Médico: ' || v, 'Médico apagado'), auth.uid());
end $$;
revoke all on function public.set_order_doctor(uuid, text) from public, anon;
grant execute on function public.set_order_doctor(uuid, text) to authenticated;

-- Trocar o nome da OS pelo nome que está no laboratório: só quem aprova.
create or replace function public.use_lab_client_name(p_order_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o public.service_orders; h public.supplier_history; v text;
begin
 if auth.uid() is null or coalesce(public.current_app_role(),'') not in ('admin','gestor') then
  raise exception 'Somente administrador ou gestão troca o nome pelo do laboratório.';
 end if;
 select * into o from public.service_orders where id = p_order_id for update;
 if not found then raise exception 'OS não encontrada.'; end if;
 h := public.order_lab_history(o.id);
 v := public.lab_person_name(h.client_name);
 if v is null then raise exception 'O laboratório não tem nome para esta OS.'; end if;
 if v = o.client_name then return v; end if;
 update public.service_orders set client_name = v where id = o.id;
 insert into public.order_status_history (order_id, from_status, to_status, note, user_id)
 values (o.id, o.status, o.status, left('Nome trocado pelo do laboratório: ' || o.client_name || ' → ' || v, 500), auth.uid());
 return v;
end $$;
revoke all on function public.use_lab_client_name(uuid) from public, anon;
grant execute on function public.use_lab_client_name(uuid) to authenticated;

-- Completa as OS que já passaram pelo robô ou estão no histórico (só campos vazios).
select public.fill_order_from_lab(o.id) from public.service_orders o
 where o.status <> 'cancelado' and (exists (select 1 from public.supplier_order_snapshots s where s.order_id = o.id)
  or exists (select 1 from public.supplier_history h where h.os_number in (o.number, o.external_order_id)));

commit;
