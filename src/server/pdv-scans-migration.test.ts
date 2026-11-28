import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const user = "00000000-0000-4000-8000-000000000001";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key); insert into auth.users values('${user}');
    create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
    create table profiles(id uuid primary key references auth.users(id), full_name text, role text, active boolean default true);
    insert into profiles values('${user}','Alex Ferreira','montador',true);
    create function public.current_app_role() returns text language sql as $$select role from profiles where id = auth.uid()$$;
    create table service_orders(id uuid primary key default gen_random_uuid(), status text);
  `);
  await db.exec(readFileSync("supabase/migrations/20261128210000_pdv_scans.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

it("guarda o bipe com quem fez, sem mexer na OS", async () => {
  const order = (await db.query<{ id: string }>("insert into service_orders(status) values('pronto') returning id")).rows[0].id;
  await db.query("insert into pdv_scans(user_name, order_id, action, result, title, detail) values('Alex Ferreira',$1,'laboratorio','ok','4521','Laboratório: Essilor')", [order]);
  const rows = (await db.query<Record<string, unknown>>("select user_id, action, result from pdv_scans")).rows;
  expect(rows).toEqual([{ user_id: user, action: "laboratorio", result: "ok" }]);
  await expect(db.query("insert into pdv_scans(action, result) values('x','talvez')")).rejects.toThrow();
  const status = (await db.query<{ status: string }>("select status from service_orders where id=$1", [order])).rows[0].status;
  expect(status).toBe("pronto");
});
