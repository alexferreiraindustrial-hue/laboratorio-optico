import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
const repeat = "10000000-0000-4000-8000-000000000003";
const hidden = "10000000-0000-4000-8000-000000000004";
const migration = readFileSync("supabase/migrations/20261219012441_seller_portal_supplier_status.sql", "utf8");
const scope = readFileSync("supabase/migrations/20261120210000_portal_permission_fail_closed.sql", "utf8");
const payload = async (token: string) => (await db.query<{row: Record<string, unknown>}>(
  "select portal_orders_tracking($1, '', $2::uuid[]) as row", [token, [a, b, repeat, hidden]],
)).rows.map(({ row }) => row);

beforeAll(async () => {
  await db.exec(`
    create table portal_credentials(subject_type text, seller_id uuid, store_id uuid);
    create table service_orders(id uuid primary key, seller_id uuid, store_id uuid, audit_off_at timestamptz, frame_state text, lens_arrived_at timestamptz,
      lens_expected_at timestamptz, lens_supplier_ref text, medical_review_required boolean, medical_review_approved_at timestamptz,
      assistance_kind text, followup_reason text, followup_note text, followup_since timestamptz);
    create table order_status_history(order_id uuid, to_status text, created_at timestamptz);
    create table supplier_order_snapshots(order_id uuid, data jsonb, collected_at timestamptz);
    create function portal_credential(p_token text, p_ip_hash text) returns portal_credentials language sql as $$
      select case when p_token='seller' then 'seller' when p_token='store' then 'store' end,
             case when p_token='seller' then '${a}'::uuid end,
             case when p_token='store' then '${b}'::uuid end
    $$;
    insert into service_orders(id,seller_id,store_id,audit_off_at) values
      ('${a}','${a}','${b}',null), ('${b}','${b}','${b}',null), ('${repeat}','${a}','${b}',null), ('${hidden}','${a}','${b}',transaction_timestamp());
    insert into supplier_order_snapshots
      select i, jsonb_build_object('last_stage', old, 'private', 'not projected'),
        (date_trunc('day',transaction_timestamp() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') - interval '1 minute'
      from (values ('${a}'::uuid,'Em produção'), ('${repeat}'::uuid,'Em produção')) t(i, old);
    insert into supplier_order_snapshots
      select i, jsonb_build_object('last_stage', step, 'private', 'not projected'),
        (date_trunc('day',transaction_timestamp() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
      from (values ('${a}'::uuid,'Expedição'), ('${b}'::uuid,'Outro acesso'), ('${repeat}'::uuid,'em produção'), ('${hidden}'::uuid,'Fora da fila')) t(i, step);
    insert into supplier_order_snapshots values ('${a}', '{"last_stage":"Expedição","private":"not projected"}', transaction_timestamp());
  `);
  await db.exec(scope);
  await db.exec(migration);
}, 20000);
afterAll(async () => { await db.close(); });
it("shows only scoped supplier fields and hides another vendor and audited-off order's new fields", async () => {
  const rows=await payload("seller");
  expect(rows.map(r => r.id)).not.toContain(b);
  expect(rows.find(r => r.id === a)?.lab).toEqual({ stage: "Expedição", collected_at: expect.any(String) });
  expect(rows.find(r => r.id === hidden)).toMatchObject({ hidden: true, lab: null, external_moved_at: null });
  expect(await payload("unknown")).toEqual([]);
  expect((await payload("store")).every(r => r.lab === null && r.external_moved_at === null)).toBe(true);
});
it("counts actual stage changes but does not treat repeat checks as movement", async () => {
  const rows = await payload("seller");
  expect(rows.find(r => r.id === a)?.external_moved_at).toEqual(expect.any(String));
  expect(rows.find(r => r.id === repeat)?.external_moved_at).toBeNull();
  const saved = await db.query<{status: number}>("select count(*)::int as status from service_orders");
  expect(saved.rows[0].status).toBe(4);
});
