import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const read = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8").replace(/\r\n/g, "\n");
const slice = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const init = read("20261019120000_init.sql");
const lab = "00000000-0000-4000-8000-0000000000a1", store = "00000000-0000-4000-8000-0000000000b1", ana = "00000000-0000-4000-8000-0000000000c1", gestora = "00000000-0000-4000-8000-0000000000c2", user = "00000000-0000-4000-8000-0000000000d1";
let db: PGlite;

type Result = { duplicate: boolean; id: string; number: string; client_name: string; can_convert?: boolean; linked?: boolean };
const register = async (over: { kind?: string; text?: string; old?: string; next?: string; client?: string; lenses?: boolean; convert?: boolean } = {}) =>
  (await db.query<{ v: Result }>("select register_assistance($1,$2,$3,$4,$5,$6,$7,false,$8) v", [over.kind ?? "ar_craquelado", over.text ?? "", over.old ?? "", over.next ?? "", over.client ?? "", lab, over.lenses ?? true, over.convert ?? false])).rows[0].v;
const order = async (id: string) => (await db.query<Record<string, unknown>>("select * from service_orders where id=$1", [id])).rows[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
  create role anon;create role authenticated;create schema auth;
  create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  set test.role='admin';
  create table laboratories(id uuid primary key,name text);create table stores(id uuid primary key,active boolean default true);
  create table sellers(id uuid primary key,name text,active boolean default true,is_manager boolean not null default false,created_at timestamptz default now());
  create table seller_stores(seller_id uuid,store_id uuid);
  create table service_orders(id uuid primary key default gen_random_uuid(),number text unique,client_name text not null,external_order_id text,seller_id uuid,store_id uuid,laboratory_id uuid not null,entered_at timestamptz default now(),due_at timestamptz,completed_at timestamptz,status text,service_description text not null,notes text,priority text,lens_spec jsonb,created_by uuid,updated_by uuid,created_at timestamptz default now());
  create table order_status_history(order_id uuid,from_status text,to_status text,note text,user_id uuid);
  create sequence os;create function next_os_number() returns text language sql as $$select 'OS-2026-'||lpad(nextval('os')::text,6,'0')$$;
  create function ensure_assembly_steps(uuid) returns void language sql as $$select$$;`);
  await db.exec(slice(read("20261019180000_stores_portal.sql"), "create or replace function public.assert_order_parties(", "drop function if exists public.create_service_order("));
  await db.exec(slice(read("20261123100000_medical_assistance.sql"), "alter table public.service_orders", "create or replace function public.configure_medical_review("));
  await db.exec(slice(read("20261123150000_fast_operations_client_followup.sql"), "create or replace function public.create_service_order(", "create or replace function public.change_order_status("));
  await db.exec(slice(read("20261217210000_manager_assistance.sql"), "alter table public.service_orders drop constraint", "insert into public.sellers"));
  await db.exec(slice(read("20261217210000_manager_assistance.sql"), "create or replace function public.apply_manager_assistance()", "create or replace function public.create_manager_assistance("));
  await db.exec(slice(init, "create or replace function public.guard_order_controlled_fields()", "$$;") + "$$;");
  await db.exec("create trigger orders_guard before insert or update on service_orders for each row execute function guard_order_controlled_fields()");
  await db.exec(`insert into laboratories values('${lab}','Lab');insert into stores values('${store}');insert into sellers(id,name,is_manager) values('${ana}','Ana',false),('${gestora}','Gestora',true);
  insert into service_orders(number,client_name,seller_id,store_id,laboratory_id,due_at,status,service_description) values('500','Joana Teste','${ana}','${store}','${lab}',now()+interval '1 day','aguardando_lentes','Óculos');`);
  const before = (await db.query("select * from service_orders")).rows;
  const migration = read("20261217230000_assistance_ids.sql");
  await db.exec(migration); await db.exec(migration);
  expect((await db.query("select * from service_orders")).rows).toEqual(before.map((row) => ({ ...(row as object), assistance_original_number: null })));
}, 30000);
afterAll(async () => { await db?.close(); });

it("usa o ID novo como número da OS e guarda o antigo, sem prazo e sem mexer na original", async () => {
  const before = await db.query("select * from service_orders where number='500'");
  const result = await register({ old: " 500 ", next: " 9001 " });
  expect(result).toMatchObject({ duplicate: false, number: "9001", client_name: "Joana Teste", linked: true });
  expect(await order(result.id)).toMatchObject({ number: "9001", assistance_original_number: "500", due_at: null, assistance_kind: "ar_craquelado", status: "aguardando_lentes", seller_id: gestora });
  expect((await db.query("select * from service_orders where number='500'")).rows).toEqual(before.rows);
});

it("não trava quando a OS antiga é de fora do sistema, falta o ID novo ou a descrição", async () => {
  const outside = await register({ old: "123-antiga", next: "9002", kind: "outro", lenses: false });
  expect(await order(outside.id)).toMatchObject({ number: "9002", client_name: "OS 123-antiga", assistance_original_number: "123-antiga", assistance_origin_order_id: null, status: "aguardando_montagem" });
  const later = await register({ old: "500" });
  expect(later.number).toMatch(/^OS-2026-/);
  // O ID novo pode ser completado depois, pela edição da OS.
  await db.query("update service_orders set external_order_id='9003' where id=$1", [later.id]);
  expect(await register({ client: "Só o nome" })).toMatchObject({ duplicate: false, client_name: "Só o nome", linked: false });
  expect((await register({ old: "500", next: "500" })).number).toMatch(/^OS-2026-/);
});

it("ID novo já usado não some com o lançamento: avisa e deixa marcar a OS como assistência", async () => {
  await db.exec(`insert into service_orders(number,client_name,seller_id,laboratory_id,due_at,status,service_description) values('700','Rui','${ana}','${lab}',now()+interval '1 day','aguardando_lentes','Óculos')`);
  const warned = await register({ old: "500", next: "700" });
  expect(warned).toMatchObject({ duplicate: true, can_convert: true, client_name: "Rui" });
  expect(await order(warned.id)).toMatchObject({ assistance_kind: null });
  const done = await register({ old: "500", next: "700", convert: true });
  expect(done).toMatchObject({ duplicate: false, id: warned.id, linked: true });
  expect(await order(warned.id)).toMatchObject({ client_name: "Rui", seller_id: ana, assistance_kind: "ar_craquelado", assistance_original_number: "500", due_at: null });
  expect(await register({ next: "700", convert: true })).toMatchObject({ duplicate: true, can_convert: false });
});

it("recusa só o que não dá para registrar", async () => {
  await expect(register()).rejects.toThrow("Informe o ID antigo");
  await expect(register({ kind: "inventado", old: "1" })).rejects.toThrow("tipo de assistência");
  await db.exec("set test.role='consulta'");
  await expect(register({ old: "1" })).rejects.toThrow("Sem permissão");
  await db.exec("set test.role='admin'");
});
