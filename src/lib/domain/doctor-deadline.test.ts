import { describe, expect, it } from "vitest";
import { forecastOrder, orderAtDoctor } from "./forecast";
import { benchDeadlineSignal } from "./bench";

const now = new Date("2026-12-03T12:00:00-03:00");
const past = "2026-12-01T12:00:00-03:00";

describe("OS na conferência do médico", () => {
  it("reconhece a OS montada que espera o médico", () => {
    expect(orderAtDoctor({ status: "em_conferencia", medical_review_required: true, medical_review_approved_at: null })).toBe(true);
    expect(orderAtDoctor({ status: "em_conferencia", medical_review_required: true, medical_review_approved_at: "2026-12-02T10:00:00Z" })).toBe(false);
    expect(orderAtDoctor({ status: "em_montagem", medical_review_required: true, medical_review_approved_at: null })).toBe(false);
  });
  it("prazo vencido no médico não vira atrasada", () => {
    const f = forecastOrder({ status: "em_conferencia", dueAt: past, now, atDoctor: true });
    expect(f.risk).toBe("no_medico");
    expect(f.reason).toMatch(/Prazo excedido/);
  });
  it("sem o médico, o mesmo prazo continua atrasado", () => {
    expect(forecastOrder({ status: "em_conferencia", dueAt: past, now }).risk).toBe("atrasada");
  });
  it("na bancada mostra que excedeu, sem nível de atraso", () => {
    const signal = benchDeadlineSignal({ status: "em_conferencia", dueAt: past, medical_review_required: true, medical_review_approved_at: null, steps: [] } as never, now);
    expect(signal.level).toBe("normal");
    expect(signal.label).toMatch(/Prazo excedido · pronta/);
  });
});
