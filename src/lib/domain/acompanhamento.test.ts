import { describe, expect, it } from "vitest";
import { atDoctor, followupLabel, trackingLabel, validateFollowup } from "./acompanhamento";

describe("acompanhamento", () => {
  it("valida motivo e observação", () => {
    expect(validateFollowup("", "")).toMatch(/motivo/);
    expect(validateFollowup("outro", " ")).toMatch(/observação/);
    expect(validateFollowup("ar_craquelado", "")).toBeNull();
    expect(followupLabel("bloqueio_medico")).toBe("Bloqueado pelo médico");
  });
  it("separa médico e acompanhamento", () => {
    expect(atDoctor({ status: "em_conferencia", medical_review_required: true })).toBe(true);
    expect(atDoctor({ status: "pronto", medical_review_required: true, medical_review_approved_at: "2026-11-29" })).toBe(false);
    expect(trackingLabel({ status: "em_montagem", assistance_kind: "garantia" })).toBe("Garantia");
    expect(trackingLabel({ status: "entregue", followup_reason: "atraso" })).toBeNull();
  });
});
