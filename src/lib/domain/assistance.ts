// Assistência registrada no nome da gestora: sem prazo, conta o tempo no laboratório.
export const ASSISTANCE_KINDS = {
  ar_craquelado: "AR craquelado",
  lente_riscada: "Lente riscada",
  nao_adaptacao: "Não adaptação",
  armacao: "Problema na armação",
  garantia: "Garantia",
  refacao: "Refação",
  prescricao: "Alteração de prescrição",
  outro: "Outra · escrever",
} as const;
export type AssistanceKind = keyof typeof ASSISTANCE_KINDS;

/** Tipos que normalmente começam com a troca da lente. */
export const NEEDS_LENSES: AssistanceKind[] = ["ar_craquelado", "lente_riscada", "nao_adaptacao", "garantia", "refacao", "prescricao"];

export type ManagerAssistanceInput = {
  sellerId: string;
  kind: string;
  description: string;
  clientName: string;
  reference: string;
  needsLenses: boolean;
  medical: boolean;
};

export function validateAssistance(input: ManagerAssistanceInput): string | null {
  if (!input.sellerId) return "Escolha a gestora.";
  if (!Object.hasOwn(ASSISTANCE_KINDS, input.kind)) return "Escolha o tipo de assistência.";
  if (input.kind === "outro" && input.description.trim().length < 3) return "Escreva qual é a assistência.";
  if (input.description.trim().length > 450) return "Descreva a assistência em até 450 caracteres.";
  if (!input.clientName.trim() && !input.reference.trim()) return "Informe o cliente ou o número da OS.";
  if (input.clientName.trim().length > 200) return "O nome do cliente deve ter até 200 caracteres.";
  if (input.reference.trim().length > 80) return "O número da OS deve ter até 80 caracteres.";
  return null;
}

/** "No laboratório há 3 dias": para de contar quando fica pronta. */
export function labTimeLabel(enteredAt: string, until?: string | null, now = new Date()) {
  const end = until ? Date.parse(until) : now.getTime();
  const hours = Math.max(0, Math.floor((end - Date.parse(enteredAt)) / 36e5));
  const days = Math.floor(hours / 24);
  const time = days ? `${days} dia${days === 1 ? "" : "s"}` : hours ? `${hours} h` : "menos de 1 h";
  return until ? `Ficou ${time} no laboratório` : `No laboratório há ${time}`;
}

/** Assistência sem prazo combinado: mostra o tempo no laboratório no lugar do prazo. */
export function countsLabTime(order: { assistance_kind?: string | null; due_at?: string | null }) {
  return Boolean(order.assistance_kind) && !order.due_at;
}
