import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261218190000_order_lab_data.sql", "utf8");
const user = "00000000-0000-4000-8000-0000000000d1";
let db: PGlite;
const one = async <T,>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows[0];
const order = (number: string, name: string, extra = "") => one<{ id: string }>(
  `insert into service_orders(number, client_name, entered_at${extra ? ", lab_invoice_number" : ""}) values ($1, $2, '2026-12-10T12:00:00Z'${extra ? ", $3" : ""}) returning id`, extra ? [number, name, extra] : [number, name]);
const history = (os: string, over: Record<string, string | null> = {}) => db.query(
  `insert into supplier_history(provider, supplier_id, os_number, ordered_on, client_name, doctor, invoice_number) values ('essilor-grown', $1, $2, $3, $4, $5, $6)`,
  [over.supplier_id ?? "S" + os, os, over.ordered_on ?? "2026-12-09", over.client_name ?? null, over.doctor ?? null, over.invoice_number ?? null]);
const row = (id: string) => one<{ client_name: string; lab_order_id: string | null; lab_invoice_number: string | null; doctor_name: string | null }>(
  "select client_name, lab_order_id, lab_invoice_number, doctor_name from service_orders where id = $1", [id]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); insert into auth.users values('${user}');
  create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  create table service_orders(id uuid primary key default gen_random_uuid(), number text unique, client_name text not null, external_order_id text,
    status text not null default 'aguardando_lentes', entered_at timestamptz not null, lens_supplier_ref text);
  create table order_status_history(id serial, order_id uuid, from_status text, to_status text, note text, user_id uuid);
  create table supplier_order_snapshots(id uuid primary key default gen_random_uuid(), order_id uuid, provider text, collected_at timestamptz default now(), data jsonb);
  create table supplier_history(id uuid primary key default gen_random_uuid(), provider text, supplier_id text, os_number text, ordered_on date, client_name text, doctor text,
    invoice_number text, imported_at timestamptz default now(), unique(provider, supplier_id));
  set test.role='admin';`);
  await db.exec(migration);
});
afterAll(() => db.close());

it("consulta do robô completa pedido e nota, sem mexer no número que o robô pesquisa", async () => {
  const { id } = await order("489427", "Maria Teste");
  await db.query(`insert into supplier_order_snapshots(order_id, provider, data) values ($1, 'essilor-grown', '{"supplier_id":"24558181","invoice_number":"937693.8"}')`, [id]);
  expect(await row(id)).toMatchObject({ lab_order_id: "24558181", lab_invoice_number: "937693.8", client_name: "Maria Teste" });
  expect((await one<{ lens_supplier_ref: string | null }>("select lens_supplier_ref from service_orders where id=$1", [id])).lens_supplier_ref).toBeNull();
  expect((await one<{ note: string }>("select note from order_status_history where order_id=$1", [id])).note).toBe("Dados do laboratório: pedido 24558181 · nota 937693.8");
});

it("histórico completa nome provisório ou incompleto, mas não troca nome diferente nem nota já digitada", async () => {
  const a = await order("488071", "OS 488071");
  const b = await order("487494", "Murilo");
  const e = await order("487803", "João Vitor");
  const c = await order("473309", "Giovana Mendes");
  const d = await order("489504", "Rubiana Isabel Silvestre", "111");
  await history("488071", { client_name: "LUCAS FELIPE DOS SANTOS", doctor: "DR JOSE DA SILVA" });
  await history("487494", { client_name: "MURILO GIGLIO" });
  await history("487803", { client_name: "JOAO VITOR DE OLIVEIRA" });
  await history("473309", { client_name: "GIOVANNA DE BARROS" });
  await history("489504", { client_name: "RUBIANA ISABEL FERREIRA", invoice_number: "222" });
  expect(await row(a.id)).toMatchObject({ client_name: "Lucas Felipe dos Santos", doctor_name: "Dr Jose da Silva", lab_order_id: "S488071" });
  expect((await row(b.id)).client_name).toBe("Murilo Giglio");
  expect((await row(e.id)).client_name).toBe("João Vitor de Oliveira");
  expect((await row(c.id)).client_name).toBe("Giovana Mendes");
  expect(await row(d.id)).toMatchObject({ client_name: "Rubiana Isabel Silvestre", lab_invoice_number: "111" });
});

it("ignora pedido antigo com o mesmo número e só a gestão troca o nome", async () => {
  const { id } = await order("5739", "Sonia");
  await history("5739", { client_name: "SONIA MARIA", ordered_on: "2025-02-01" });
  expect(await row(id)).toMatchObject({ client_name: "Sonia", lab_order_id: null });
  const c = await one<{ id: string }>("select id from service_orders where number='473309'");
  await db.exec("set test.role='montador'");
  await expect(db.query("select use_lab_client_name($1)", [c.id])).rejects.toThrow(/Somente/);
  await db.query("select set_order_doctor($1, '  Dra.  Ana ')", [c.id]);
  await db.exec("set test.role='gestor'");
  await db.query("select use_lab_client_name($1)", [c.id]);
  expect(await row(c.id)).toMatchObject({ client_name: "Giovanna de Barros", doctor_name: "Dra. Ana" });
});
