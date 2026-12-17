import { expect, it } from "vitest";
import type { LensSpec } from "@/lib/types";
import { frameDetails } from "./frame-details";
import { inTransit } from "./lens-progress";
import type { SupplierOrderData } from "./supplier-orders";

const supplier = (data: Record<string, unknown>) => ({ available: true, snapshots: [{ id: "1", collected_at: "2026-12-17T12:00:00Z", data: { provider: "zeiss", query_ref: "1", account: "Loja", supplier_id: null, history: [], ...data } }] }) as unknown as SupplierOrderData;
const spec = (data: Record<string, string> = {}) => data as unknown as LensSpec;
const values = (details: ReturnType<typeof frameDetails>) => Object.fromEntries((details?.measures ?? []).map((item) => [item.label, item.value]));

it("lê as medidas da ZEISS que vieram só no texto, na ordem do portal", () => {
  const details = frameDetails(supplier({ observation: "Produto: X\nMedidas da armação: 18mm, 41mm, 54mm, 55mm\nMaterial da armação: Metal" }), spec({ frame_width: "50" }));
  expect(values(details)).toEqual({ "Ponte": "18mm", "Aro vertical": "41mm", "Aro horizontal": "54mm", "Diagonal maior": "55mm" });
  expect(details).toMatchObject({ source: "laboratorio", material: "Metal" });
});

it("não arrisca trocar medidas quando o texto foge do formato, e usa as digitadas na loja", () => {
  const details = frameDetails(supplier({ observation: "Medidas da armação: 18mm, 41mm, 54mm" }), spec({ frame_width: "54", frame_bridge: "18 mm" }));
  expect(details?.source).toBe("loja");
  expect(values(details)).toEqual({ "Aro horizontal": "54mm", "Ponte": "18 mm" });
  expect(frameDetails(undefined, spec())).toBeNull();
});

it("só mostra em percurso quando o laboratório registrou a expedição", () => {
  expect(inTransit({ stage: "Expedição", collectedAt: "2026-12-17T12:00:00Z", dispatchedAt: "16/12/2026 18:00" })).toBe(true);
  expect(inTransit({ stage: "Antirrisco", collectedAt: "2026-12-17T12:00:00Z" })).toBe(false);
  expect(inTransit(undefined)).toBe(false);
});
