import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { filterManagerOrders, groupBySeller, countStages, NO_SELLER } from "@/lib/domain/manager";
import type { ManagerOverview } from "./manager";

const migration = readFileSync("supabase/migrations/20261217190000_manager_access.sql", "utf8");
const portal = readFileSync("supabase/migrations/20261019180000_stores_portal.sql", "utf8").replace(/\r\n/g, "\n");
const rateHit = portal.slice(portal.indexOf("create or replace function public.portal_rate_hit"), portal.indexOf("create or replace function public.portal_credential("));
const ana = "00000000-0000-4000-8000-000000000001", bia = "00000000-0000-4000-8000-000000000002", saiu = "00000000-0000-4000-8000-000000000003";
const password = "senha-ficticia-1";
let db: PGlite;

async function value<T>(sql: string, args: unknown[] = []) { return (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v; }
async function login(pass = password, ip = "ip-teste") { return value<{ ok: boolean; token?: string }>("manager_login($1,$2,$3)", [" Gerente ", pass, ip]); }
async function save(pass = password) { await db.query("select save_manager_access('Gerente Teste','Gerente',$1)", [pass]); }

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
  create role anon;create role authenticated;create schema auth;create schema extensions;create extension pgcrypto schema extensions;
  grant usage on schema extensions to anon,authenticated;
  create function auth.uid() returns uuid language sql as $$select null::uuid$$;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  create table portal_rate_buckets(bucket text primary key,hits integer,window_start timestamptz);
  create table sellers(id uuid primary key,name text,active boolean default true);
  create table stores(id uuid primary key,trade_name text);create table laboratories(id uuid primary key,name text);
  create table service_orders(id uuid primary key default gen_random_uuid(),number text,client_name text default 'Cliente fictício',external_order_id text,seller_id uuid,store_id uuid,laboratory_id uuid,entered_at timestamptz default now(),due_at timestamptz,status text,service_description text,priority text default 'normal',lens_supplier_ref text,lens_expected_at timestamptz,lens_arrived_at timestamptz,frame_state text,audit_off_at timestamptz,medical_review_required boolean,medical_review_approved_at timestamptz,assistance_kind text,assistance_origin_order_id uuid,followup_reason text,followup_note text,followup_since timestamptz);
  create table order_status_history(order_id uuid,from_status text,to_status text,created_at timestamptz default now());
  create table supplier_order_snapshots(order_id uuid,data jsonb,collected_at timestamptz default now());
  create function portal_supplier_summary(uuid) returns jsonb language sql as $$select null::jsonb$$;
  insert into sellers values('${ana}','Ana',true),('${bia}','Bia',true),('${saiu}','Saiu',false);
  ${rateHit}`);
  await db.exec(migration);
}, 30000);
beforeEach(async () => {
  await db.exec(`reset role;set test.role='admin';delete from manager_access;delete from portal_rate_buckets;delete from order_status_history;delete from service_orders;
  insert into service_orders(number,seller_id,status,due_at,medical_review_required) values
   ('1','${ana}','aguardando_lentes',now()-interval '1 day',false),('2','${ana}','pronto',now()-interval '1 day',false),('3','${ana}','pronto',now()+interval '1 day',true),
   ('4','${saiu}','em_montagem',null,false),('5',null,'aguardando_montagem',null,false),('6','${ana}','cancelado',null,false),('7','${ana}','entregue',null,false),('8','${ana}','entregue',null,false),('9','${ana}','em_montagem',null,false);
  update service_orders set audit_off_at=now() where number='9';
  insert into order_status_history(order_id,to_status,created_at) select id,'entregue',now()-case number when '7' then interval '2 days' else interval '60 days' end from service_orders where number in('7','8');`);
  await save();
});
afterAll(async () => { await db?.close(); });

it("mostra todas as vendedoras e OS por etapa, inclusive sem vendedora", async () => {
  const { token } = await login();
  const data = await value<ManagerOverview>("manager_overview($1)", [token]);
  expect(data.name).toBe("Gerente Teste");
  expect(data.orders.map((order) => order.number).sort()).toEqual(["1", "2", "3", "4", "5", "7"]);
  const groups = groupBySeller(data.sellers, data.orders);
  expect(groups.map((group) => group.name).sort()).toEqual(["Ana", "Bia", "Saiu", "Sem vendedora"]);
  expect(groups[0]).toMatchObject({ name: "Ana", counts: { total: 3, production: 2, late: 1, delivered: 1, stages: { lentes: 1, conferencia: 1, pronta: 1 } } });
  const all = countStages(data.orders);
  expect(all).toMatchObject({ total: 5, production: 4, ready: 1, late: 1, delivered: 1 });
  expect(groups.reduce((sum, group) => sum + group.counts.total, 0)).toBe(all.total);
  // Cada número do painel abre exatamente a mesma quantidade de OS.
  expect(filterManagerOrders(data.orders, { etapa: "producao" })).toHaveLength(all.production);
  expect(filterManagerOrders(data.orders, { etapa: "atrasadas" })).toHaveLength(all.late);
  expect(filterManagerOrders(data.orders, { etapa: "entregue" })).toHaveLength(all.delivered);
  expect(filterManagerOrders(data.orders, { v: NO_SELLER })).toHaveLength(1);
  expect(filterManagerOrders(data.orders, { q: "FICTICIO" })).toHaveLength(6);
});

it("só entra com a senha certa e conta as tentativas erradas", async () => {
  expect(await login("errada")).toEqual({ ok: false });
  for (let i = 0; i < 19; i += 1) await login("errada");
  await expect(login()).rejects.toThrow("Muitas tentativas");
  // Trocar de endereço não renova as tentativas do mesmo login.
  await expect(login(password, "outro-ip")).rejects.toThrow("Muitas tentativas");
});

it("encerra a sessão ao sair, trocar a senha, desativar ou vencer", async () => {
  const open = async () => (await login()).token;
  const seen = (token?: string) => value("manager_overview($1)", [token]);
  let token = await open();
  expect(await seen(token)).not.toBeNull();
  await db.query("select manager_logout($1)", [token]);
  expect(await seen(token)).toBeNull();
  token = await open(); await save("outra-senha-ficticia");
  expect(await seen(token)).toBeNull();
  expect((await login()).ok).toBe(false);
  await save(); token = await open();
  await db.exec("update manager_sessions set expires_at=now()-interval '1 minute'");
  expect(await seen(token)).toBeNull();
  token = await open();
  await db.exec("select set_manager_access_active(id,false) from manager_access");
  expect(await seen(token)).toBeNull();
  expect((await login()).ok).toBe(false);
  expect(await value("manager_order_detail($1,(select id from service_orders where number='1'))", [token])).toBeNull();
});

it("mostra o detalhe sem OS em off e não expõe tabelas nem cadastro a quem não é gestor", async () => {
  const { token } = await login();
  expect(await value("manager_order_detail($1,(select id from service_orders where number='1'))", [token])).toMatchObject({ number: "1", seller_name: "Ana", late: true });
  expect(await value("manager_order_detail($1,(select id from service_orders where number='9'))", [token])).toBeNull();
  await db.exec("set test.role='montador'");
  await expect(save()).rejects.toThrow("Apenas administrador");
  expect((await db.query("select * from list_manager_access()")).rows).toHaveLength(0);
  await db.exec("set test.role='';set role anon");
  expect(await value("manager_overview($1)", [token])).not.toBeNull();
  for (const sql of ["select * from manager_access", "select * from manager_sessions", "select save_manager_access('x','y','z')", "select manager_session_name('x')", "select * from list_manager_access()"]) await expect(db.query(sql)).rejects.toThrow("permission denied");
  await db.exec("reset role");
});

it("pode ser reaplicada sem perder o acesso e sem mexer nas OS", async () => {
  const before = (await db.query("select * from service_orders order by number")).rows;
  await db.exec(migration);
  expect((await db.query("select * from service_orders order by number")).rows).toEqual(before);
  expect((await login()).ok).toBe(true);
});
