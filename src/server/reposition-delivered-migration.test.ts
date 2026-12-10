import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const user = "00000000-0000-4000-8000-000000000001";
const row = async (id: string) => (await db.query<Record<string, unknown>>("select * from service_orders where id=$1", [id])).rows[0];
const history = async (id: string) => (await db.query<{ from_status: string; to_status: string; note: string }>("select from_status,to_status,note from order_status_history where order_id=$1", [id])).rows;
const followups = async (id: string) => (await db.query("select * from client_delivery_followups where order_id=$1", [id])).rows.length;

async function delivered(contacted = false) {
  await db.exec("set app.status_write='on'; set app.followup_write='on'");
  const id = (await db.query<{ id: string }>(
    "insert into service_orders(status,completed_at,delivered_at,lens_arrived_at,frame_state,client_name) values('entregue','2026-12-10T11:53:04Z','2026-12-10T11:53:05Z','2026-12-07T20:38:00Z','unknown','Cliente') returning id",
  )).rows[0].id;
  await db.query("insert into client_delivery_followups(order_id,contacted_at) values($1,$2)", [id, contacted ? "2026-12-15T10:00:00Z" : null]);
  await db.exec("set app.status_write='off'; set app.followup_write='off'");
  return id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
    create function public.current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    set test.role='gestor';
    create table service_orders(id uuid primary key default gen_random_uuid(), client_name text, status text not null, completed_at timestamptz, delivered_at timestamptz,
      lens_arrived_at timestamptz, frame_state text check (frame_state in ('unknown','present','vta')), medical_review_required boolean, medical_review_approved_at timestamptz,
      updated_by uuid, notes text default 'Não alterar');
    create table order_status_history(order_id uuid, from_status text, to_status text, note text, user_id uuid);
    create table client_delivery_followups(order_id uuid, contacted_at timestamptz);
    create table steps(order_id uuid);
    create function public.ensure_assembly_steps(p uuid) returns void language sql as $$insert into steps values(p)$$;
    create function guard() returns trigger language plpgsql as $$begin
      if new.status is distinct from old.status and current_setting('app.status_write',true) is distinct from 'on' then raise exception 'Altere o status pela movimentação operacional.'; end if;
      if (new.medical_review_required is distinct from old.medical_review_required or new.medical_review_approved_at is distinct from old.medical_review_approved_at)
        and current_setting('app.followup_write',true) is distinct from 'on' then raise exception 'Use o acompanhamento.'; end if;
      if coalesce(new.medical_review_required,false) and new.medical_review_approved_at is null and new.status in ('pronto','entregue') then raise exception 'Aguardando liberação médica'; end if;
      return new; end$$;
    create trigger g before update on service_orders for each row execute function guard();
  `);
  await db.exec(readFileSync("supabase/migrations/20261210180000_reposition_from_delivered.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

it("gestor desfaz a entrega e manda para o médico", async () => {
  const id = await delivered();
  await db.query("select reposition_order($1,'em_conferencia','cliente voltou, vai ao médico')", [id]);
  expect(await row(id)).toMatchObject({ status: "em_conferencia", delivered_at: null, completed_at: null, medical_review_required: true, medical_review_approved_at: null, notes: "Não alterar" });
  expect(await followups(id)).toBe(0);
  const [entry] = await history(id);
  expect(entry).toMatchObject({ from_status: "entregue", to_status: "em_conferencia" });
  expect(entry.note).toBe("Entrega desfeita: cliente voltou, vai ao médico · entrega registrada antes: 10/12/2026 08:53");
});

it("desfaz entrega de volta para a gaveta de prontos", async () => {
  const id = await delivered();
  await db.query("select reposition_order($1,'pronto','não foi entregue ainda')", [id]);
  const order = await row(id);
  expect(order).toMatchObject({ status: "pronto", delivered_at: null });
  expect(order.completed_at).toBeTruthy();
});

it("mantém o acompanhamento que já teve contato com o cliente", async () => {
  const id = await delivered(true);
  await db.query("select reposition_order($1,'em_montagem','refazer a montagem')", [id]);
  expect(await row(id)).toMatchObject({ status: "em_montagem" });
  expect(await followups(id)).toBe(1);
});

it("montador não desfaz entrega e cancelada continua travada", async () => {
  const id = await delivered();
  await db.exec("set test.role='montador'");
  await expect(db.query("select reposition_order($1,'em_montagem','x x x')", [id])).rejects.toThrow("gestor ou administrador");
  await db.exec("set test.role='gestor'");
  expect(await row(id)).toMatchObject({ status: "entregue" });
  await db.exec("set app.status_write='on'");
  const cancelled = (await db.query<{ id: string }>("insert into service_orders(status,client_name) values('cancelado','C') returning id")).rows[0].id;
  await db.exec("set app.status_write='off'");
  await expect(db.query("select reposition_order($1,'pronto','x x x')", [cancelled])).rejects.toThrow("cancelada");
});
