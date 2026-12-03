import { expect, it } from "vitest";
import { comparePrescription } from "./prescription-comparison";
import { normalizeSupplierReport } from "./supplier-orders";

it("compara somente grau e medidas com valores dos dois lados", () => {
  const snapshot = normalizeSupplierReport({
    provider: "zeiss",
    query_ref: "OS1",
    supplier_id: "12345",
    collected_at: "2026-12-03T12:00:00Z",
    last_stage: "Pedido em produção",
    expected_delivery_raw: "05/12/2026",
    details: {product:"Produto externo", frame_dimensions:"18 / 36 / 52 / 56", pupillary_distance:"OD: 31,5 mm / OE: 30 mm"},
    prescription: {OD: {sphere:"−2.00", axis:"90°", addition:"+1.50"}},
  }, {queryRef:"OS1",account:"Loja teste"}, new Date("2026-12-03T12:00:00Z"));

  const rows = comparePrescription({
    od_sphere:"-2,0", od_axis:"90", addition:"1,50", od_dnp:"31.50", oe_dnp:"31",
    frame_width:"53", frame_bridge:"18 mm", lens_name:"Produto da loja",
  }, snapshot);
  expect(rows.filter(row => row.status === "different").map(row => row.label)).toEqual(["DNP OE", "Aro horizontal"]);
  expect(rows.find(row => row.label === "Esférico OD")?.status).toBe("match");
  expect(rows.find(row => row.label === "Eixo OD")?.status).toBe("match");
  expect(rows.find(row => row.label === "Adição OE")?.status).toBe("missing");
  expect(rows.some(row => row.label.includes("Lente"))).toBe(false);
  expect(comparePrescription({od_sphere:"0"})[0]?.status).toBe("missing");

  snapshot.prescription.OD = { lens_description: "Pronta ESF: -2,00 CIL: -0,75", fields: [] };
  expect(comparePrescription({lens_kind:"pronta",od_sphere:"-2",od_cylinder:"0"},snapshot)
    .filter(row => row.label.endsWith("OD")).slice(0,2).map(row => row.status)).toEqual(["match","different"]);
  expect(comparePrescription({lens_kind:"surfacada",od_sphere:"-2"},snapshot)[0]?.status).toBe("missing");
  snapshot.prescription.OD.lens_description = "REF 200075";
  expect(comparePrescription({lens_kind:"pronta",od_sphere:"-2"},snapshot)[0]?.status).toBe("missing");
});
