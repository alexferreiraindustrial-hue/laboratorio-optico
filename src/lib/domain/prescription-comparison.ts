import type { LensSpec } from "@/lib/types";
import type { SupplierSnapshot } from "./supplier-orders";

const EYE_FIELDS = [
  ["sphere", "longeEsferico", "Esférico"],
  ["cylinder", "longeCilindrico", "Cilíndrico"],
  ["axis", "longeEixo", "Eixo"],
  ["addition", "adicao", "Adição"],
  ["dnp", "dnp", "DNP"],
  ["height", "altura", "Altura de montagem"],
] as const;
const FRAME_FIELDS = [
  ["width", "Aro horizontal"],
  ["height", "Aro vertical"],
  ["bridge", "Ponte"],
  ["diagonal", "Diagonal maior"],
] as const;

function comparable(value?: string) {
  const clean = value?.trim().replace(/^−/, "-");
  const number = clean && /^[-+]?\d+(?:[.,]\d+)?(?:\s*(?:mm|°))?$/i.exec(clean);
  return number ? Number(number[0].replace(/\s*(?:mm|°)$/i, "").replace(",", ".")) : null;
}

function readyLensPower(description: string | null | undefined, kind: "sphere" | "cylinder") {
  const label = kind === "sphere" ? "(?:ESF|ESFÉRICO)" : "(?:CIL|CILÍNDRICO)";
  const units = new RegExp(`\\b${label}\\s*[:=]\\s*([+−-]?\\d{1,2}(?:[.,]\\d{1,3})?)(?![\\d.,])`, "giu");
  const matches = [...(description ?? "").matchAll(units)];
  return matches.length === 1 ? matches[0][1] : undefined;
}

export function comparePrescription(spec: LensSpec, supplier?: SupplierSnapshot) {
  const eyes = (["OD", "OE"] as const).flatMap(eye => {
    const prefix = eye === "OD" ? "od" : "oe";
    const ordered = supplier?.prescription[eye];
    return EYE_FIELDS.map(([key, source, label]) => {
      const explicit = ordered?.fields.find(field => field.source_id === `${source}${eye}`)?.value?.trim();
      const fromDescription = spec.lens_kind === "pronta" && (key === "sphere" || key === "cylinder")
        ? readyLensPower(ordered?.lens_description, key) : undefined;
      return {
        label: `${label} ${eye}`,
        store: spec[`${prefix}_${key}`] || (key === "addition" ? spec.addition : undefined),
        laboratory: explicit || fromDescription,
      };
    });
  });
  const frame = FRAME_FIELDS.map(([key, label]) => ({
    label,
    store: spec[`frame_${key}`],
    laboratory: supplier?.frame_measures?.[key],
  }));
  return [...eyes, ...frame].filter(row => row.store?.trim() || row.laboratory?.trim()).map(row => {
    const store = comparable(row.store);
    const laboratory = comparable(row.laboratory);
    const status = store === null || laboratory === null ? "missing" : store === laboratory ? "match" : "different";
    return { ...row, status } as const;
  });
}
