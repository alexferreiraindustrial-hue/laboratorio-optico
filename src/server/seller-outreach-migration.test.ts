import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261221120000_seller_outreach.sql", "utf8");
const portal = readFileSync("supabase/migrations/20261019180000_stores_portal.sql", "utf8").replace(/\r\n/g, "\n");
const rateHit = portal.slice(portal.indexOf("create or replace function public.portal_rate_hit"), portal.indexOf("create or replace function public.portal_can_see("));
const gil = "00000000-0000-4000-8000-000000000001", bia = "00000000-0000-4000-8000-000000000002", loja = "00000000-0000-4000-8000-000000000009";
const tokenGil = "g".repeat(40), tokenBia = "b".repeat(40), tokenLoja = "l".repeat(40);
const ip = "ip-de-teste-1234567890";
let db: PGlite;

async function call<T>(sql: string, args: unknown[] = []) { return (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v; }
const zap = (i: number) => `55129999900${String(i).padStart(2, "0")}`;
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
  await db.exec("reset role;delete from outreach_events;delete from outreach_uploads;delete from portal_rate_buckets;update outreach_settings set daily_ideal=9,daily_max=19,gap_seconds=90;");
});
afterAll(async () => { await db?.close(); });

it("não guarda nome nem telefone de cliente", async () => {
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "respondeu"]);
  await call("seller_outreach_upload($1,$2,$3,$4,$5,$6)", [tokenGil, ip, 371, 361, 546295, 260]);
  const dump = JSON.stringify((await db.query("select * from outreach_events")).rows) + JSON.stringify((await db.query("select * from outreach_uploads")).rows);
  expect(dump).not.toContain("99999001");
  expect(dump).not.toContain("CLIENTE");
  const columns = (await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_name in ('outreach_events','outreach_uploads')")).rows.map((row) => row.column_name);
  expect(columns).not.toContain("name");
  expect(columns).not.toContain("phone");
});

it("cada vendedora só vê os próprios contatos, e a loja não entra", async () => {
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  const gilState = await call<{ contacts: Record<string, { status: string }>; settings: { daily_max: number } }>("seller_outreach_state($1,$2,$3)", [tokenGil, ip, [zap(1), zap(2)]]);
  expect(Object.keys(gilState.contacts)).toEqual([zap(1)]);
  expect(gilState.contacts[zap(1)].status).toBe("avisado");
  expect(gilState.settings.daily_max).toBe(19);
  const biaState = await call<{ contacts: Record<string, unknown> }>("seller_outreach_state($1,$2,$3)", [tokenBia, ip, [zap(1)]]);
  expect(biaState.contacts).toEqual({});
  await expect(call("seller_outreach_state($1,$2,$3)", [tokenLoja, ip, []])).rejects.toThrow("não é de um vendedor");
  await expect(call("seller_outreach_state($1,$2,$3)", ["x".repeat(40), ip, []])).rejects.toThrow("Link inválido");
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, "123"])).rejects.toThrow("WhatsApp inválido");
});

it("tabelas fechadas para acesso direto", async () => {
  await db.exec("set role anon");
  await expect(db.query("select * from outreach_events")).rejects.toThrow();
  await expect(db.query("select * from outreach_secret")).rejects.toThrow();
  await db.exec("reset role");
});

it("conta os envios do dia e trava no máximo", async () => {
  await db.exec("update outreach_settings set daily_ideal=1,daily_max=2,gap_seconds=30");
  expect((await call<{ sent_today: number }>("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(0)])).sent_today).toBe(1);
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)])).rejects.toThrow("Espere um pouco");
  await db.exec("update outreach_events set created_at=now()-interval '5 minutes'");
  expect((await call<{ sent_today: number }>("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)])).sent_today).toBe(2);
  await db.exec("update outreach_events set created_at=now()-interval '5 minutes'");
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(2)])).rejects.toThrow("Limite de 2");
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(3), "naoquer"]);
  await db.exec("update outreach_settings set daily_max=19");
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(3)])).rejects.toThrow("não receber");
});

it("dono vê o resumo de todas e muda a campanha; outros papéis não", async () => {
  await call("seller_outreach_upload($1,$2,$3,$4,$5,$6)", [tokenGil, ip, 3, 3, 330, 1]);
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "vaivir"]);
  await db.exec("set test.role='admin'");
  await call("outreach_settings_save($1,$2,$3,$4,$5,$6)", ["promo", "lentes com 20% de desconto", "Gold Finger", 9, 19, 90]);
  const data = await call<{ settings: { campaign: string; promo: string }; sellers: Record<string, unknown>[] }>("outreach_overview()");
  expect(data.settings).toMatchObject({ campaign: "promo", promo: "lentes com 20% de desconto" });
  expect(data.sellers).toEqual([expect.objectContaining({ name: "Gil", customers: 3, whatsapp: 3, stopped: 1, contacted: 1, answered: 1, coming: 1 })]);
  await expect(call("outreach_settings_save($1,$2,$3,$4,$5,$6)", ["promo", "", "", 9, 30, 90])).rejects.toThrow("máximo 19");
  await db.exec("set test.role='operador'");
  await expect(call("outreach_overview()")).rejects.toThrow("Apenas gestor");
  await db.exec("set test.role=''");
  expect(await call("manager_outreach_overview($1)", ["sem-sessao"])).toBeNull();
});