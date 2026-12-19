import { atDoctor } from "./acompanhamento";
import { zonedYmd } from "./calendar";
import { lensProgress, type LabStatus } from "./lens-progress";

type Tracking = {
  status: string;
  lab?: LabStatus | null;
  lens_arrived_at?: string | null;
  lens_expected_at?: string | null;
  frame_state?: string | null;
  medical_review_required?: boolean | null;
  medical_review_approved_at?: string | null;
  entered_at?: string | null;
  moved_at?: string | null;
  external_moved_at?: string | null;
  completed_at?: string | null;
  delivered_at?: string | null;
};

export function sellerTracking(order: Tracking) {
  const progress = lensProgress(order.lab);
  const supplier = progress?.transit && !order.lab?.dispatched_at
    ? "Romaneio emitido"
    : progress?.transit ? "Enviado pelo fornecedor" : progress?.label ?? "Sem atualização do fornecedor";
  let internal: string;
  if (atDoctor(order)) internal = "Com o médico · aguardando liberação";
  else switch (order.status) {
    case "aguardando_lentes":
      internal = order.lens_arrived_at
        ? order.frame_state === "vta" ? "Lente recebida · aguardando armação" : "Lente recebida no Lab Gold"
        : "Lente ainda não recebida no Lab Gold";
      break;
    case "aguardando_montagem": internal = "Aguardando montagem"; break;
    case "em_montagem": internal = "Em montagem"; break;
    case "em_correcao": internal = "Em correção"; break;
    case "em_conferencia": internal = "Em conferência no Lab Gold"; break;
    case "pronto": internal = "Pronto · na gaveta do laboratório"; break;
    case "entregue": internal = "Saída do laboratório registrada"; break;
    case "cancelado": internal = "Cancelada"; break;
    default: internal = "Etapa não informada"; break;
  }
  return { supplier, internal, consultedAt: order.lab?.collected_at ?? null };
}

/** Uma leitura do fornecedor não é uma mudança de etapa da OS. */
export function sellerOrderMovedOnDay(order: Tracking, day: string) {
  return [order.entered_at, order.moved_at, order.external_moved_at, order.lens_arrived_at, order.medical_review_approved_at, order.completed_at, order.delivered_at]
    .some((value) => {
      if (!value) return false;
      const date = new Date(value);
      return Number.isFinite(date.getTime()) && zonedYmd(date) === day;
    });
}
