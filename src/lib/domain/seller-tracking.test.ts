import { describe, expect, it } from "vitest";
import { sellerOrderMovedOnDay, sellerTracking } from "./seller-tracking";

describe("seller order tracking", () => {
  it("keeps dispatch and physical receipt independent", () => {
    const lab = { stage: "Expedição", dispatched_at: "18/12/2026", collected_at: "2026-12-18T20:00:00Z" };
    expect(sellerTracking({ status: "aguardando_lentes", lab })).toEqual({
      supplier: "Enviado pelo fornecedor", internal: "Lente ainda não recebida no Lab Gold", consultedAt: lab.collected_at,
    });
    expect(sellerTracking({ status: "aguardando_lentes", lab, lens_arrived_at: "2026-12-18T20:30:00Z", frame_state: "vta" }).internal).toBe("Lente recebida · aguardando armação");
  });
  it("does not turn a shipping manifest into a physical shipment", () => {
    expect(sellerTracking({ status: "aguardando_lentes", lab: { step: "Emissão de romaneio" } }).supplier).toBe("Romaneio emitido");
  });
  it("separates the doctor, ready, and departure from the laboratory", () => {
    expect(sellerTracking({ status: "pronto", medical_review_required: true }).internal).toMatch(/médico/);
    expect(sellerTracking({ status: "pronto", medical_review_required: true, medical_review_approved_at: "2026-12-18T15:00:00Z" }).internal).toMatch(/gaveta/);
    expect(sellerTracking({ status: "entregue" }).internal).toBe("Saída do laboratório registrada");
  });
  it("uses São Paulo's calendar and excludes a repeat consultation", () => {
    const status = "em_montagem";
    expect(sellerOrderMovedOnDay({ status, moved_at: "2026-12-19T02:59:59Z" }, "2026-12-18")).toBe(true);
    expect(sellerOrderMovedOnDay({ status, moved_at: "2026-12-19T03:00:00Z" }, "2026-12-18")).toBe(false);
    expect(sellerOrderMovedOnDay({ status, lab: { collected_at: "2026-12-18T23:00:00Z" } }, "2026-12-18")).toBe(false);
    expect(sellerOrderMovedOnDay({ status, external_moved_at: "2026-12-18T23:00:00Z" }, "2026-12-18")).toBe(true);
  });
});
