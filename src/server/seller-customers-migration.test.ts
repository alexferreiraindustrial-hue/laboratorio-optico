import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261221120000_seller_customers.sql", "utf8");
const portal = readFileSync("supabase/migrations/20261019180000_stores_portal.sql", "utf8").replace(/\r\n/g, "\n");
const rateHit = portal.slice(portal.indexOf("create or replace function public.portal_rate_hit"), portal.indexOf("create or replace function public.portal_can_see("));
const gil = "00000000-0000-4000-8000-000000000001", bia = "00000000-0000-4000-8000-000000000002", loja = "00000000-0000-4000-8000-000000000009";
const tokenGil = "g".repeat(40), tokenBia = "b".repeat(40), tokenLoja = "l".repeat(40);
const ip = "ip-de-teste-1234567890";
let db: PGlite;

async function call<T>(sql: string, args: unknown[] = []) { return (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v; }
const rows = (n: number, prefix = "C") => JSON.stringify(Array.from({ length: n }, (_, i) => ({
  code: `${prefix}${i}`, name: `CLIENTE ${i}`, ddd: "12", phones: ["99999-0000"], whatsapp: `55129999900${String(i).padStart(2, "0")}`,
  buys: { 2022: 100, 2025: i * 10 }, total: 100 + i * 10, last_year: i ? 2025 : 2022,
})));

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
  create role anon;create role authenticated;create schema auth;create schema extensions;create extension pgcrypto schema extensions;
  grant usage on schema extensions to anon,authenticated;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  create table portal_rate_buckets(bucket text primary key,hits integer,window_start timestamptz);
  create table sellers(id uuid primary key,name text,active boolean default true);
  create table stores(id uuid primary key,trade_name text,active boolean default true);
  create table portal_credentials(id uuid primary key default gen_random_uuid(),subject_type text,store_id uuid,seller_id uuid,token_hash text unique,token_prefix text,revoked_at timestamptz,last_used_at timestamptz);
  create table manager_access(id uuid primary key default gen_random_uuid(),name text,active boolean default true);
  create table manager_sessions(token_hash text,manager_id uuid,expires_at timestamptz);
  create function manager_session_name(p_token text) returns text language sql as $$select m.name from manager_sessions s join manager_access m on m.id=s.manager_id where s.token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and s.expires_at>now()$$;
  insert into sellers values('${gil}','Gil',true),('${bia}','Bia',true);
  insert into stores values('${loja}','Loja 5',true);
  insert into portal_credentials(subject_type,seller_id,token_hash,token_prefix) values
    ('seller','${gil}',encode(extensions.digest('${tokenGil}','sha256'),'hex'),'g'),
    ('seller','${bia}',encode(extensions.digest('${tokenBia}','sha256'),'hex'),'b');
  insert into portal_credentials(subject_type,store_id,token_hash,token_prefix) values('store','${loja}',encode(extensions.digest('${tokenLoja}','sha256'),'hex'),'l');
  ${rateHit}`);
  await db.exec(migration);
}, 30000);

beforeEach(async () => {
  await db.exec("reset role;delete from seller_customer_events;delete from seller_customers;delete from portal_rate_buckets;update outreach_settings set daily_ideal=9,daily_max=19,gap_seconds=90;");
});
afterAll(async () => { await db?.close(); });

it("cada vendedora só vê os próprios clientes, e a loja não entra", async () => {
  await call("seller_customers_import($1,$2,$3::jsonb)", [tokenGil, ip, rows(3)]);
  await call("seller_customers_import($1,$2,$3::jsonb)", [tokenBia, ip, rows(2, "B")]);
  const listGil = await call<{ customers: { code: string }[]; settings: { daily_max: number } }>("seller_customers_list($1,$2)", [tokenGil, ip]);
  expect(listGil.customers.map((item) => item.code).sort()).toEqual(["C0", "C1", "C2"]);
  expect(listGil.settings.daily_max).toBe(19);
  await expect(call("seller_customers_list($1,$2)", [tokenLoja, ip])).rejects.toThrow("não é de um vendedor");
  await expect(call("seller_customers_list($1,$2)", ["x".repeat(40), ip])).rejects.toThrow("Link inválido");
  const idGil = (await db.query<{ id: string }>(`select id from seller_customers where seller_id='${gil}' limit 1`)).rows[0].id;
  await expect(call("seller_customer_sent($1,$2,$3)", [tokenBia, ip, idGil])).rejects.toThrow("Cliente não encontrado");
});

it("tabelas fechadas para acesso direto", async () => {
  await db.exec("set role anon");
  await expect(db.query("select * from seller_customers")).rejects.toThrow();
  await db.exec("reset role");
});

it("atualizar a planilha mantém o acompanhamento e esconde quem saiu", async () => {
  await call("seller_customers_import($1,$2,$3::jsonb)", [tokenGil, ip, rows(3)]);
  const id = (await db.query<{ id: string }>("select id from seller_customers where code='C1'")).rows[0].id;
  await call("seller_customer_update($1,$2,$3,$4,$5)", [tokenGil, ip, id, "vaivir", "vem sábado"]);
  const again = await call<{ total: number; new: number }>("seller_customers_import($1,$2,$3::jsonb)", [tokenGil, ip, JSON.stringify([{ code: "C1", name: "CLIENTE 1 NOVO", total: 999 }, { code: "C9", name: "NOVO" }])]);
  expect(again).toEqual({ total: 2, new: 1 });
  const list = await call<{ customers: { code: string; status: string; note: string; total: number; name: string }[] }>("seller_customers_list($1,$2)", [tokenGil, ip]);
  expect(list.customers.map((item) => item.code).sort()).toEqual(["C1", "C9"]);
  expect(list.customers.find((item) => item.code === "C1")).toMatchObject({ status: "vaivir", note: "vem sábado", total: 999, name: "CLIENTE 1 NOVO" });
});

it("conta os envios do dia e trava no máximo", async () => {
  await call("seller_customers_import($1,$2,$3::jsonb)", [tokenGil, ip, rows(4)]);
  await db.exec("update outreach_settings set daily_ideal=1,daily_max=2,gap_seconds=30");
  const ids = (await db.query<{ id: string }>("select id from seller_customers order by code")).rows.map((row) => row.id);
  const first = await call<{ sent_today: number }>("seller_customer_sent($1,$2,$3)", [tokenGil, ip, ids[0]]);
  expect(first.sent_today).toBe(1);
  await expect(call("seller_customer_sent($1,$2,$3)", [tokenGil, ip, ids[1]])).rejects.toThrow("Espere um pouco");
  await db.exec("update seller_customer_events set created_at=now()-interval '5 minutes'");
  expect((await call<{ sent_today: number }>("seller_customer_sent($1,$2,$3)", [tokenGil, ip, ids[1]])).sent_today).toBe(2);
  await db.exec("update seller_customer_events set created_at=now()-interval '5 minutes'");
  await expect(call("seller_customer_sent($1,$2,$3)", [tokenGil, ip, ids[2]])).rejects.toThrow("Limite de 2");
  const status = (await db.query<{ status: string; sent_count: number }>(`select status,sent_count from seller_customers where id='${ids[0]}'`)).rows[0];
  expect(status).toEqual({ status: "avisado", sent_count: 1 });
  await call("seller_customer_update($1,$2,$3,$4,$5)", [tokenGil, ip, ids[3], "naoquer", null]);
  await db.exec("update outreach_settings set daily_max=19");
  await expect(call("seller_customer_sent($1,$2,$3)", [tokenGil, ip, ids[3]])).rejects.toThrow("não receber");
});

it("dono vê o resumo de todas e muda a campanha; outros papéis não", async () => {
  await call("seller_customers_import($1,$2,$3::jsonb)", [tokenGil, ip, rows(3)]);
  await db.exec("set test.role='admin'");
  await call("outreach_settings_save($1,$2,$3,$4,$5,$6)", ["promo", "lentes com 20% de desconto", "Gold Finger", 9, 19, 90]);
  const data = await call<{ settings: { campaign: string; promo: string }; sellers: { name: string; customers: number; whatsapp: number; stopped: number }[] }>("outreach_overview()");
  expect(data.settings).toMatchObject({ campaign: "promo", promo: "lentes com 20% de desconto" });
  expect(data.sellers).toEqual([expect.objectContaining({ name: "Gil", customers: 3, whatsapp: 3, stopped: 1 })]);
  await expect(call("outreach_settings_save($1,$2,$3,$4,$5,$6)", ["promo", "", "", 9, 30, 90])).rejects.toThrow("máximo 19");
  await db.exec("set test.role='operador'");
  await expect(call("outreach_overview()")).rejects.toThrow("Apenas gestor");
  await db.exec("set test.role=''");
  expect(await call("manager_outreach_overview($1)", ["sem-sessao"])).toBeNull();
});
