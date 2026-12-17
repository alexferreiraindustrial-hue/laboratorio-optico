import { describe, expect, it } from "vitest";
import { ALL_LENSES, belongsTo, locationAction } from "./location-audit";

const os = (status: string, over = {}) => ({ status, seller_id: "ana", laboratory_id: "zeiss", frame_state: null, lens_arrived_at: null, audit_off_at: null, ...over });

describe("auditoria por local", () => {
  it("OS bipada na gaveta de aguardando lente volta para aguardando lente", () => {
    for (const status of ["em_montagem", "aguardando_montagem", "pronto", "em_correcao"]) {
      expect(locationAction(os(status), ALL_LENSES)).toMatchObject({ kind: "mover", to: "aguardando_lentes" });
    }
    expect(locationAction(os("aguardando_lentes"), ALL_LENSES)).toMatchObject({ kind: "ok" });
  });

  it("OS em Off encontrada na gaveta volta a ficar ativa", () => {
    expect(locationAction(os("aguardando_lentes", { audit_off_at: "2026-12-14" }), ALL_LENSES)).toMatchObject({ kind: "mover", to: "aguardando_lentes" });
  });

  it("outro laboratório no cadastro avisa, mas não impede", () => {
    expect(locationAction(os("em_montagem"), "lab:essilor")).toEqual({ kind: "mover", to: "aguardando_lentes", note: "No cadastro está outro laboratório" });
    expect(belongsTo(os("aguardando_lentes"), "lab:essilor")).toBe(false);
    expect(belongsTo(os("aguardando_lentes"), ALL_LENSES)).toBe(true);
  });

  it("na gaveta da vendedora não inventa que ficou pronta", () => {
    expect(locationAction(os("aguardando_lentes"), "seller:ana")).toEqual({ kind: "escolher" });
    expect(locationAction(os("em_montagem"), "seller:ana")).toMatchObject({ kind: "mover", to: "pronto" });
    expect(locationAction(os("aguardando_lentes", { frame_state: "vta", lens_arrived_at: "x" }), "seller:ana")).toMatchObject({ kind: "ok" });
  });

  it("montagem, médico e OS encerrada", () => {
    expect(locationAction(os("aguardando_lentes"), "montagem")).toMatchObject({ kind: "mover", to: "em_montagem" });
    expect(locationAction(os("pronto"), "medico")).toMatchObject({ kind: "mover", to: "em_conferencia" });
    expect(locationAction(os("entregue"), ALL_LENSES)).toEqual({ kind: "encerrada" });
  });
});
