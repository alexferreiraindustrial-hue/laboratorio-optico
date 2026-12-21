import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261221180000_seller_three_devices.sql", "utf8");
const portal = readFileSync("supabase/migrations/20261019180000_stores_portal.sql", "utf8").replace(/\r\n/g, "\n");
const rateHit = portal.slice(portal.indexOf("create or replace function public.portal_rate_hit"), portal.indexOf("create or replace function public.portal_credential("));
const ana = "00000000-0000-4000-8000-000000000001", bia = "00000000-0000-4000-8000-000000000002";
let db: PGlite;

async function login(who: string) {
  return (await db.query<{ v: { token: string } }>("select seller_app_login($1, 'senha-boa', 'ip-de-teste-123') v", [who])).rows[0].v.token;
}
async function active(token: string) {
  const { rows } = await db.query<{ ok: boolean }>(
    "select revoked_at is null ok from portal_credentials where token_hash = encode(extensions.digest($1, 'sha256'), 'hex')", [token]);
  return rows[0].ok;
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
  create schema extensions;create extension pgcrypto schema extensions;
  create table portal_rate_buckets(bucket text primary key,hits integer,window_start timestamptz);
  create table sellers(id uuid primary key,name text,quick_code int,email text,active boolean default true,access_pin_hash text);
  create table portal_credentials(id uuid primary key default gen_random_uuid(),subject_type text,seller_id uuid,token_hash text unique,token_prefix text,
    access_kind text,revoked_at timestamptz,created_at timestamptz not null default clock_timestamp());
  insert into sellers values('${ana}','Ana',1,null,true,extensions.crypt('senha-boa',extensions.gen_salt('bf'))),
    ('${bia}','Bia',2,null,true,extensions.crypt('senha-boa',extensions.gen_salt('bf')));
  `);
  await db.exec(rateHit);
  await db.exec(migration);
});
afterAll(async () => { await db.close(); });

it("keeps the seller signed in on up to three devices and drops only the oldest one", async () => {
  const first = await login("v1");
  const second = await login("v1");
  const third = await login("v1");
  expect([await active(first), await active(second), await active(third)]).toEqual([true, true, true]);

  const fourth = await login("v1");
  expect([await active(first), await active(second), await active(third), await active(fourth)]).toEqual([false, true, true, true]);
  const open = await db.query<{ n: number }>(`select count(*)::int n from portal_credentials where seller_id = '${ana}' and revoked_at is null`);
  expect(open.rows[0].n).toBe(3);
});

it("does not touch another seller's devices or links that are not app logins", async () => {
  await db.exec(`insert into portal_credentials(subject_type,seller_id,token_hash,token_prefix,access_kind) values('seller','${ana}','link-do-lab','link','link')`);
  const bias = [await login("v2"), await login("v2")];
  for (let i = 0; i < 4; i += 1) await login("v1");
  expect([await active(bias[0]), await active(bias[1])]).toEqual([true, true]);
  const link = await db.query<{ ok: boolean }>("select revoked_at is null ok from portal_credentials where token_hash = 'link-do-lab'");
  expect(link.rows[0].ok).toBe(true);
});

it("still refuses a wrong password", async () => {
  await expect(db.query("select seller_app_login('v1', 'errada', 'ip-de-teste-123')")).rejects.toThrow("inválidos");
});
