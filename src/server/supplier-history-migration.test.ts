import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { checkRow, parseSearch, prescriptionLine } from "@/lib/domain/supplier-history";

const migration = readFileSync("supabase/migrations/20261218120000_supplier_history.sql", "utf8");
const user = "00000000-0000-4000-8000-0000000000d1";
let db: PGlite;
const row = (over: Record<string, unknown> = {}) => ({ provider: "essilor-grown", supplier_id: "24032587", os_number: "478943", ordered_on: "2026-08-20", client_name: "Cliente fictício", lenses: "VS KLAR POLY", invoice_number: "871554.8", data: { produtos: [{ code: "3050", description: "VS KLAR POLY", quantity: "2,00" }] }, ...over });
const load = (rows: unknown[]) => db.query<{ n: number }>("select import_supplier_history($1::jsonb) as n", [JSON.stringify(rows)]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${user}');
  create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  create table service_orders(id uuid primary key default gen_random_uuid(),number text);set test.role='admin';`);
  await db.exec(migration);
});
afterAll(() => db.close());

it("importa sem criar OS e não duplica o mesmo pedido", async () => {
  expect((await load([row(), row({ supplier_id: "2", os_number: "2" })])).rows[0].n).toBe(2);
  await load([row({ client_name: "Outro nome" })]);
  const all = await db.query<{ client_name: string }>("select client_name from supplier_history order by supplier_id");
  expect(all.rows.map((r) => r.client_name)).toEqual(["Cliente fictício", "Outro nome"]);
  expect((await db.query<{ n: number }>("select count(*)::int n from service_orders")).rows[0].n).toBe(0);
});

it("recusa valores e quem não é da gestão", async () => {
  await expect(load([row({ data: { produtos: [{ description: "R$ 90,50" }] } })])).rejects.toThrow(/valores/);
  await expect(load([row({ ordered_on: "20/08/2026" })])).rejects.toThrow(/data/);
  await db.exec("set test.role='montador'");
  await expect(load([row()])).rejects.toThrow(/permissão/);
  await db.exec("set test.role='admin'");
});

it("confere linhas e busca", () => {
  expect(checkRow(row() as never)).toBeNull();
  expect(checkRow(row({ data: { obs: "Valor 10" } }) as never)).toBe("tem valor");
  expect(parseSearch("47")).toBeNull();
  expect(parseSearch(" 871554.8 ")).toMatchObject({ numeric: true, number: "871554.8" });
  expect(parseSearch("Maria")).toMatchObject({ numeric: false, text: "Maria" });
  expect(prescriptionLine({ longeEsferico: "+4,50", longeCilindrico: "-2,00", dnp: "32,50" })).toBe("Esf. +4,50 · Cil. -2,00 · DNP 32,50");
});

it("trata OS com letras como número", () => {
  expect(parseSearch("OE485923")).toMatchObject({ numeric: true, digits: "485923" });
  expect(parseSearch("1019R")).toMatchObject({ numeric: true, digits: "1019" });
  expect(parseSearch("Maria 2")).toMatchObject({ numeric: false });
});

it("gerente busca o histórico só com sessão válida", async () => {
  await db.exec(`create or replace function manager_session_name(p_token text) returns text language sql as $$select case when p_token='ok' then 'Gerente' end$$;`);
  await db.exec(readFileSync("supabase/migrations/20261218150000_manager_history.sql", "utf8"));
  await load([row({ supplier_id: "77", os_number: "OE485923", client_name: "Ana Teste" })]);
  const find = async (token: string, q: string) => (await db.query<{ r: { os_number: string }[] | null }>("select manager_search_history($1,$2) r", [token, q])).rows[0].r;
  expect(await find("x", "485923")).toBeNull();
  expect((await find("ok", "485923"))?.map((r) => r.os_number)).toEqual(["OE485923"]);
  expect((await find("ok", "ana te"))?.length).toBe(1);
});
