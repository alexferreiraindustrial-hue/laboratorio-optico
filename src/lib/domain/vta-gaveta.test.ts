import { describe, expect, it } from "vitest";
import { forecastOrder } from "./forecast";
import { noticeOrders, type NoticeOrder } from "./notices";
import { drawerWaitingFrame, isLateOrder } from "./operations";
import { radarGroups, type RadarOrder } from "./pdv";

const now = new Date("2026-11-30T15:00:00-03:00");
const past = "2026-11-28T12:00:00-03:00";
const vta = { status: "aguardando_lentes", frame_state: "vta", lens_arrived_at: "2026-11-29T10:00:00-03:00", due_at: past };

describe("VTA com a lente na gaveta", () => {
  it("não conta atraso, só quando a lente chegou e a OS segue aguardando a armação", () => {
    expect(drawerWaitingFrame(vta)).toBe(true);
    expect(isLateOrder(vta, now)).toBe(false);
    expect(isLateOrder({ ...vta, lens_arrived_at: null }, now)).toBe(true);
    expect(isLateOrder({ ...vta, frame_state: "present" }, now)).toBe(true);
    expect(drawerWaitingFrame({ ...vta, status: "em_montagem" })).toBe(false);
  });
  it("previsão vira 'Gaveta · aguardando armação'", () => {
    const f = forecastOrder({ status: "aguardando_lentes", dueAt: past, now, waitingFrame: true });
    expect(f.risk).toBe("aguardando_armacao");
    expect(forecastOrder({ status: "aguardando_lentes", dueAt: past, now }).risk).toBe("atrasada");
  });
  it("sai do radar do PDV e dos avisos de prazo", () => {
    const order = { id: "1", number: "10", external_order_id: null, client_name: "A", status: "aguardando_lentes", due_at: past, lens_expected_at: null, frame_state: "vta", lens_arrived_at: vta.lens_arrived_at } as RadarOrder;
    expect(radarGroups([order], now).lanes.atrasada).toHaveLength(0);
    const notice = { ...order, seller_id: null, seller_name: null, entered_at: past, completed_at: null, lens_supplier_ref: "1", laboratory_name: "X" } as unknown as NoticeOrder;
    expect(noticeOrders([notice], "due", past, now.toISOString(), now)).toHaveLength(0);
    expect(noticeOrders([notice], "vta", past, now.toISOString(), now)).toHaveLength(1);
  });
});
