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

export type AssistanceInput = {
  kind: string;
  description: string;
  clientName: string;
  /** ID da venda original. Pode ser de antes do sistema. */
  oldNumber: string;
  /** ID da assistência: vira o número da OS, usado no bipe e na conferência. */
  newNumber: string;
  needsLenses: boolean;
  medical: boolean;
};

export function validateAssistance(input: AssistanceInput): string | null {
  if (!Object.hasOwn(ASSISTANCE_KINDS, input.kind)) return "Escolha qual é a assistência.";
  if (!input.clientName.trim() && !input.oldNumber.trim() && !input.newNumber.trim()) return "Informe o ID antigo, o ID novo ou o cliente.";
  if (input.description.trim().length > 450) return "Descreva a assistência em até 450 caracteres.";
  if (input.clientName.trim().length > 200) return "O nome do cliente deve ter até 200 caracteres.";
  if (input.oldNumber.trim().length > 80 || input.newNumber.trim().length > 80) return "O ID deve ter até 80 caracteres.";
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
