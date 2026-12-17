import type { LensSpec } from "@/lib/types";
import { sameSupplierOrder, type SupplierOrderData, type SupplierSnapshot } from "./supplier-orders";

export type FrameDetails = { source: "laboratorio" | "loja"; measures: { label: string; value: string }[]; material: string | null; shape: string | null };

const LABELS = [["width", "Aro horizontal"], ["height", "Aro vertical"], ["bridge", "Ponte"], ["diagonal", "Diagonal maior"]] as const;
const MEASURE = /^\d{1,3}(?:[.,]\d{1,3})?\s*(?:mm)?$/i;
const withUnit = (value: string) => (/mm$/i.test(value.trim()) ? value.trim() : `${value.trim()}mm`);

function line(snapshot: SupplierSnapshot, label: string) {
  return snapshot.observation?.split("\n").find((item) => item.startsWith(`${label}: `))?.slice(label.length + 2).trim() || null;
}

/** Medidas gravadas na consulta; nas da ZEISS que vieram só no texto, lê a linha "Medidas da armação". */
function measuresOf(snapshot: SupplierSnapshot): SupplierSnapshot["frame_measures"] {
  if (snapshot.frame_measures && Object.keys(snapshot.frame_measures).length) return snapshot.frame_measures;
  if (snapshot.provider !== "zeiss") return {};
  const parts = line(snapshot, "Medidas da armação")?.split(/,\s+|\s*[/×x;]\s*/i) ?? [];
  // Ordem do portal: ponte, vertical, horizontal, diagonal. Fora disso não arrisca trocar uma medida.
  if (parts.length !== 4 || !parts.every((part) => MEASURE.test(part))) return {};
  const [bridge, height, width, diagonal] = parts;
  return { bridge, height, width, diagonal };
}

/** Medidas do aro para a tela da OS: do laboratório quando ele informou; senão, as digitadas na loja. */
export function frameDetails(supplier: SupplierOrderData | undefined, spec: LensSpec): FrameDetails | null {
  const latest = supplier?.available ? supplier.snapshots[0] : undefined;
  const related = latest ? supplier!.snapshots.filter(({ data }) => sameSupplierOrder(latest.data, data)).map(({ data }) => data) : [];
  const snapshot = related.find((data) => Object.keys(measuresOf(data) ?? {}).length > 0);
  const lab = snapshot ? measuresOf(snapshot) : undefined;
  const pick = (key: string) => related.map((data) => line(data, key)).find(Boolean) ?? null;
  const measures = LABELS.flatMap(([key, label]) => {
    const value = (lab ? lab[key] : spec[`frame_${key}`])?.trim();
    return value ? [{ label, value: withUnit(value) }] : [];
  });
  const material = pick("Material da armação");
  const shape = pick("Formato e referência");
  if (!measures.length && !material && !shape) return null;
  return { source: lab ? "laboratorio" : "loja", measures, material, shape };
}
