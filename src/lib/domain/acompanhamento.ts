// Etiqueta "Em acompanhamento": OS que está sendo acompanhada para resolver um problema.
export const FOLLOWUP_REASONS = ["ar_craquelado", "bloqueio_medico", "atraso", "garantia", "outro"] as const;
export type FollowupReason = (typeof FOLLOWUP_REASONS)[number];

export const FOLLOWUP_LABEL: Record<FollowupReason, string> = {
  ar_craquelado: "Antirreflexo craquelado",
  bloqueio_medico: "Bloqueado pelo médico",
  atraso: "Atraso",
  garantia: "Garantia",
  outro: "Combinado / lembrete",
};

export function isFollowupReason(value: unknown): value is FollowupReason {
  return typeof value === "string" && (FOLLOWUP_REASONS as readonly string[]).includes(value);
}

export function followupLabel(value: string | null | undefined) {
  return isFollowupReason(value) ? FOLLOWUP_LABEL[value] : null;
}

/** "Outro" exige observação; as demais aceitam observação opcional de até 500 caracteres. */
export function validateFollowup(reason: string, note: string): string | null {
  if (!isFollowupReason(reason)) return "Escolha o motivo do acompanhamento.";
  if (note.trim().length > 500) return "Observação com mais de 500 caracteres.";
  if (reason === "outro" && !note.trim()) return "Escreva o motivo na observação.";
  return null;
}

const ASSISTANCE_LABEL: Record<string, string> = { garantia: "Garantia", refacao: "Refação", prescricao: "Alteração de prescrição", outro: "Assistência" };

type TrackRow = {
  status: string;
  followup_reason?: string | null;
  assistance_kind?: string | null;
  medical_review_required?: boolean | null;
  medical_review_approved_at?: string | null;
};

/** Pronta, mas foi para a conferência do médico e ainda não voltou liberada. */
export function atDoctor(row: TrackRow) {
  return Boolean(row.medical_review_required) && !row.medical_review_approved_at && ["em_conferencia", "pronto"].includes(row.status);
}

export function assistanceKindLabel(kind: string | null) {
  return (kind && ASSISTANCE_LABEL[kind]) || "Assistência";
}

/** Texto do selo de acompanhamento (etiqueta do laboratório ou assistência aberta). */
export function trackingLabel(row: TrackRow) {
  if (["entregue", "cancelado"].includes(row.status)) return null;
  return followupLabel(row.followup_reason) ?? (row.assistance_kind ? assistanceKindLabel(row.assistance_kind) : null);
}
