import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const user = "00000000-0000-4000-8000-000000000001";
const order = "00000000-0000-4000-8000-0000000000aa";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key); insert into auth.users values('${user}');
    create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
    create table profiles(id uuid primary key references auth.users(id), full_name text, role text, active boolean default true);
    insert into profiles values('${user}','Alex Ferreira','montador',true);
    create function public.current_app_role() returns text language sql as $$select role from profiles where id = auth.uid()$$;
    create table sellers(id uuid primary key, name text);
    create table stores(id uuid primary key, trade_name text);
    create table laboratories(id uuid primary key, name text);
    create table service_orders(
      id uuid primary key, number text, client_name text, external_order_id text, seller_id uuid, store_id uuid,
      entered_at timestamptz default now(), due_at timestamptz, status text, service_description text, priority text,
      laboratory_id uuid, lens_supplier_ref text, lens_expected_at timestamptz, lens_arrived_at timestamptz, frame_state text,
      medical_review_required boolean, medical_review_approved_at timestamptz, assistance_kind text, assistance_origin_order_id uuid,
      lens_spec jsonb default '{}', audit_off_at timestamptz);
    insert into service_orders(id, number, client_name, status, medical_review_required) values('${order}','4521','Maria','pronto',true);
    create table order_status_history(order_id uuid, from_status text, to_status text, created_at timestamptz default now());
    insert into order_status_history(order_id, from_status, to_status) values('${order}','em_montagem','pronto');
    create table order_messages(id uuid, order_id uuid, sender_kind text, sender_label text, body text, status text, created_at timestamptz, reply_body text, replied_at timestamptz);
    create table order_chat_messages(id uuid, order_id uuid, author_kind text, author_label text, body text, created_at timestamptz);
    create table supplier_order_snapshots(order_id uuid, provider text, collected_at timestamptz, data jsonb);
    insert into supplier_order_snapshots values('${order}','essilor-grown',now(),'{"last_stage":"Expedido","account":"x","history":[{"local":"Fábrica","description":"Surfaçagem"},{"local":"Expedição","description":"Despachado"}],"products":[{"description":"Varilux"}],"supplier_id":"24474427","shipment_number":"3519007"}');
    create table portal_credentials(id uuid, subject_type text);
    create function public.portal_credential(p_token text, p_ip_hash text) returns portal_credentials language sql as $$select null::portal_credentials$$;
    create function public.portal_can_see(c portal_credentials, o service_orders) returns boolean language sql as $$select true$$;
  `);
  await db.exec(readFileSync("supabase/migrations/20261129180000_order_followup_tag.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261130180000_seller_supplier_front.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

it("marca e tira a OS do acompanhamento guardando o histórico, sem mudar o status", async () => {
  await expect(db.query("update service_orders set followup_reason='atraso' where id=$1", [order])).rejects.toThrow(/Em acompanhamento/);
  await expect(db.query("select set_order_followup($1,'outro',null)", [order])).rejects.toThrow(/observação/);
  await db.query("select set_order_followup($1,'ar_craquelado','Trocar lentes na garantia')", [order]);
  const marked = (await db.query<Record<string, unknown>>("select status, followup_reason, followup_note from service_orders where id=$1", [order])).rows[0];
  expect(marked).toEqual({ status: "pronto", followup_reason: "ar_craquelado", followup_note: "Trocar lentes na garantia" });

  const detail = (await db.query<{ d: {followup_reason:unknown;medical_review_required:unknown;supplier:{last_stage:unknown;account?:unknown;history:{description:unknown}[];products:unknown;order_ref:unknown;shipment_number:unknown}} }>("select portal_order_detail('t','i',$1) d", [order])).rows[0].d;
  expect(detail.followup_reason).toBe("ar_craquelado");
  expect(detail.medical_review_required).toBe(true);
  expect(detail.supplier.last_stage).toBe("Expedido");
  expect(detail.supplier.account).toBeUndefined();
  expect(detail.supplier.history[0].description).toBe("Despachado");
  expect(detail.supplier.products).toEqual(["Varilux"]);

  const list = (await db.query<{ t: Record<string, unknown> }>("select portal_orders_tracking('t','i',array[$1]::uuid[]) t", [order])).rows;
  expect(list[0].t.followup_reason).toBe("ar_craquelado");
  expect(list[0].t.hidden).toBe(false);
  expect(list[0].t.supplier_ref).toBe("24474427");
  expect(detail.supplier.order_ref).toBe("24474427");
  expect(detail.supplier.shipment_number).toBe("3519007");

  await db.query("select clear_order_followup($1,null)", [order]);
  const cleared = (await db.query<Record<string, unknown>>("select status, followup_reason from service_orders where id=$1", [order])).rows[0];
  expect(cleared).toEqual({ status: "pronto", followup_reason: null });
  const events = (await db.query<{ action: string }>("select action from order_followup_events order by created_at, action desc")).rows.map((r) => r.action);
  expect(events).toEqual(["marcar", "encerrar"]);
});
