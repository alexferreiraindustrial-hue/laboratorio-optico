import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("VTA mantém a chegada da lente e as OS antigas são corrigidas pelo histórico", async () => {
  const db = new PGlite();
  await db.exec(`
    create table service_orders(id int primary key, status text, frame_state text, lens_arrived_at timestamptz);
    create table order_status_history(order_id int, created_at timestamptz, note text);
    insert into service_orders values (1,'aguardando_lentes','vta',null),(2,'aguardando_lentes','vta',null),(3,'pronto','present','2026-11-20');
    insert into order_status_history values (1,'2026-11-30 11:44','Pronto desfeito: [VTA · lente chegou, aguardando armação] Auditoria'),(2,'2026-11-30 10:00','Lançada como VTA');
  `);
  await db.exec(readFileSync("supabase/migrations/20261130160000_vta_keep_lens_arrival.sql", "utf8"));
  await db.exec(`create trigger t before update on service_orders for each row execute function stamp_lens_arrival();`);
  const rows = (await db.query<{ id: number; lens: boolean }>("select id, lens_arrived_at is not null lens from service_orders order by id")).rows;
  expect(rows).toEqual([{ id: 1, lens: true }, { id: 2, lens: false }, { id: 3, lens: true }]);
  // F6 vindo de Pronto: continua com a lente; voltar para "aguardando lentes" sem VTA apaga
  await db.exec("update service_orders set status='aguardando_lentes', frame_state='vta' where id=3");
  expect((await db.query<{ l: boolean }>("select lens_arrived_at is not null l from service_orders where id=3")).rows[0].l).toBe(true);
  await db.exec("update service_orders set status='pronto', frame_state='present' where id=3; update service_orders set status='aguardando_lentes' where id=3");
  expect((await db.query<{ l: boolean }>("select lens_arrived_at is not null l from service_orders where id=3")).rows[0].l).toBe(false);
  await db.close();
});
