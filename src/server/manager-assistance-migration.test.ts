import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const read = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8").replace(/\r\n/g, "\n");
const slice = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const medical = read("20261123100000_medical_assistance.sql");
const migration = read("20261217210000_manager_assistance.sql");
const lab = "00000000-0000-4000-8000-0000000000a1", store = "00000000-0000-4000-8000-0000000000b1", ana = "00000000-0000-4000-8000-0000000000c1", user = "00000000-0000-4000-8000-0000000000d1";
let db: PGlite, gestora: string;

type Order = { id: string; number: string; client_name: string; status: string; due_at: string | null; assistance_kind: string | null; assistance_origin_order_id: string | null; service_description: string; store_id: string | null };
const create = async (over: Partial<Record<"seller" | "kind" | "text" | "client" | "ref", string>> = {}, lenses = true, doctor = false) =>
  (await db.query<Order>("select * from create_manager_assistance($1,$2,$3,$4,$5,$6,$7,$8)", [over.seller ?? gestora, over.kind ?? "ar_craquelado", over.text ?? "", over.client ?? "Cliente fictício", over.ref ?? "", lab, lenses, doctor])).rows[0];

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
  create role anon;create role authenticated;create schema auth;create schema extensions;create extension pgcrypto schema extensions;
  create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  set test.role='admin';
  create table portal_rate_buckets(bucket text primary key,hits integer,window_start timestamptz);
  create table laboratories(id uuid primary key,name text);create table stores(id uuid primary key,trade_name text,active boolean default true);
  create table sellers(id uuid primary key default gen_random_uuid(),name text,active boolean default true,notes text);
  create table seller_stores(seller_id uuid,store_id uuid,unique(seller_id,store_id));
  create table service_orders(id uuid primary key default gen_random_uuid(),number text unique,client_name text,external_order_id text,seller_id uuid,store_id uuid,laboratory_id uuid,entered_at timestamptz default now(),due_at timestamptz,completed_at timestamptz,status text,service_description text,notes text,priority text,lens_spec jsonb,created_by uuid,updated_by uuid,lens_supplier_ref text,lens_expected_at timestamptz,lens_arrived_at timestamptz,frame_state text,audit_off_at timestamptz,followup_reason text,followup_note text,followup_since timestamptz);
  create table order_status_history(order_id uuid,from_status text,to_status text,note text,user_id uuid,created_at timestamptz default now());
  create table supplier_order_snapshots(order_id uuid,data jsonb,collected_at timestamptz default now());
  create function portal_supplier_summary(uuid) returns jsonb language sql as $$select null::jsonb$$;
  create sequence os;create function next_os_number() returns text language sql as $$select 'OS-'||nextval('os')$$;
  create function ensure_assembly_steps(uuid) returns void language sql as $$select$$;`);
  const portal = read("20261019180000_stores_portal.sql");
  await db.exec(slice(portal, "create or replace function public.portal_rate_hit", "create or replace function public.portal_credential("));
  await db.exec(slice(portal, "create or replace function public.assert_order_parties(", "drop function if exists public.create_service_order("));
  await db.exec(slice(medical, "alter table public.service_orders", "create or replace function public.configure_medical_review("));
  await db.exec(slice(read("20261123150000_fast_operations_client_followup.sql"), "create or replace function public.create_service_order(", "create or replace function public.change_order_status("));
  await db.exec(read("20261217190000_manager_access.sql"));
  await db.exec(`insert into laboratories values('${lab}','Lab');insert into stores values('${store}','Loja');insert into sellers(id,name) values('${ana}','Ana');insert into seller_stores values('${ana}','${store}');
  insert into service_orders(number,client_name,seller_id,store_id,laboratory_id,due_at,status,service_description) values('500','Joana Teste','${ana}','${store}','${lab}',now()-interval '1 day','entregue','Óculos');`);
  const before = (await db.query("select * from service_orders")).rows;
  await db.exec(migration); await db.exec(migration);
  expect((await db.query("select * from service_orders")).rows).toEqual(before);
  const managers = (await db.query<{ id: string; name: string }>("select id,name from sellers where is_manager")).rows;
  expect(managers.map((item) => item.name)).toEqual(["Gestora Vanessa"]);
  gestora = managers[0].id;
}, 30000);
afterAll(async () => { await db?.close(); });

it("registra assistência sem prazo, ligada à OS original, que não muda", async () => {
  const order = await create({ ref: "500", client: "" });
  expect(order).toMatchObject({ client_name: "Joana Teste", due_at: null, assistance_kind: "ar_craquelado", status: "aguardando_lentes", service_description: "AR craquelado", store_id: store });
  expect(order.number).not.toBe("500");
  expect(order.assistance_origin_order_id).toBeTruthy();
  expect((await db.query("select status,seller_id from service_orders where number='500'")).rows).toEqual([{ status: "entregue", seller_id: ana }]);
});

it("aceita OS que não está no sistema, ida direta para a montagem e texto livre", async () => {
  expect(await create({ ref: "777", kind: "outro", text: "Ponte torta" }, false)).toMatchObject({ number: "777", status: "aguardando_montagem", service_description: "Ponte torta", assistance_origin_order_id: null, store_id: null });
  await expect(create({ kind: "outro" })).rejects.toThrow("Escreva qual");
  await expect(create({ kind: "inventado" })).rejects.toThrow("tipo de assistência");
  await expect(create({ client: "" })).rejects.toThrow("cliente ou o número");
  await expect(create({ seller: ana })).rejects.toThrow("Escolha a gestora");
  await db.exec("set test.role='consulta'");
  await expect(create()).rejects.toThrow("Sem permissão");
  await db.exec("set test.role='admin'");
});

it("qualquer serviço que vá para a gestora vira assistência sem prazo; os demais mantêm o prazo", async () => {
  await db.exec(`insert into service_orders(number,client_name,seller_id,due_at,status) values('600','X','${ana}',now()+interval '1 day','em_montagem')`);
  const get = async () => (await db.query<Order>("select * from service_orders where number='600'")).rows[0];
  expect(await get()).toMatchObject({ assistance_kind: null });
  expect((await get()).due_at).not.toBeNull();
  await db.query("update service_orders set seller_id=$1 where number='600'", [gestora]);
  expect(await get()).toMatchObject({ assistance_kind: "outro", due_at: null });
  await db.exec("update service_orders set due_at=now() where number='600'");
  expect((await get()).due_at).toBeNull();
});

it("mostra a assistência e a etapa da lente no painel da gerente", async () => {
  await db.exec("select save_manager_access('Gerente','demo','senha-ficticia-1');insert into supplier_order_snapshots(order_id,data) select id,'{\"last_stage\":\"DIGITAL 1\",\"dispatched_at_raw\":\"\",\"history\":[{\"description\":\"Entrada na empresa\"},{\"description\":\"Termino digital 1\"}]}' from service_orders where number='777'");
  const { token } = (await db.query<{ token: string }>("select manager_login('demo','senha-ficticia-1','ip')->>'token' token")).rows[0];
  const { v } = (await db.query<{ v: { sellers: object[]; orders: (Order & { late: boolean; lab: object })[] } }>("select manager_overview($1) v", [token])).rows[0];
  expect(v.sellers).toContainEqual({ id: gestora, name: "Gestora Vanessa", manager: true });
  expect(v.orders.find((order) => order.number === "777")).toMatchObject({ assistance_kind: "outro", late: false, due_at: null, lab: { stage: "DIGITAL 1", step: "Termino digital 1", dispatched_at: null } });
});
