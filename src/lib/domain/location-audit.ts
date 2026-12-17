// Auditoria por local: o que fazer com cada OS bipada numa gaveta.
import { auditPositionOf, type AuditOrder, type AuditPosition } from "./audit";

export type LocatedOrder = AuditOrder & { seller_id: string | null; laboratory_id: string | null; audit_off_at?: string | null };
/** Gaveta única de "aguardando lente", com todos os laboratórios juntos. */
export const ALL_LENSES = "lentes";

const isLens = (key: string) => key === ALL_LENSES || key.startsWith("lab:");
const idOf = (key: string) => key.split(":")[1];

/** A OS deveria estar neste local, segundo o sistema? */
export function belongsTo(order: LocatedOrder, key: string) {
  const position = auditPositionOf(order);
  if (key === ALL_LENSES) return position === "aguardando_lentes";
  if (key.startsWith("lab:")) return order.laboratory_id === idOf(key) && position === "aguardando_lentes";
  if (key.startsWith("seller:")) return order.seller_id === idOf(key) && (position === "pronto" || position === "vta");
  if (key === "montagem") return position === "aguardando_montagem" || position === "em_montagem";
  return key === "medico" && position === "em_conferencia";
}

export type AuditAction =
  | { kind: "ok"; note?: string }
  | { kind: "mover"; to: AuditPosition; note?: string }
  /** Na gaveta da vendedora a OS pode estar pronta ou só com a lente: quem audita escolhe. */
  | { kind: "escolher" }
  | { kind: "encerrada" };

export function locationAction(order: LocatedOrder, key: string): AuditAction {
  const position = auditPositionOf(order);
  if (!position) return { kind: "encerrada" };
  const off = Boolean(order.audit_off_at);
  const settle = (to: AuditPosition, note?: string): AuditAction => (position === to && !off ? { kind: "ok", note } : { kind: "mover", to, note });
  if (isLens(key)) return settle("aguardando_lentes", key !== ALL_LENSES && order.laboratory_id !== idOf(key) ? "No cadastro está outro laboratório" : undefined);
  if (key === "montagem") return settle(position === "aguardando_montagem" ? position : "em_montagem");
  if (key === "medico") return settle("em_conferencia");
  const note = order.seller_id !== idOf(key) ? "No cadastro está outra vendedora" : undefined;
  if (position === "aguardando_lentes") return { kind: "escolher" };
  return settle(position === "vta" ? "vta" : "pronto", note);
}
