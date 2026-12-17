// Andamento da lente no laboratório externo, pela etapa que o próprio laboratório registra.
// Os percentuais seguem a ordem real das etapas nos pedidos já consultados (Essilor e ZEISS).
export type LabStatus = {
  /** Etapa atual mostrada no portal. */
  stage?: string | null;
  /** Última movimentação do histórico (mais precisa, quando existe). */
  step?: string | null;
  dispatched_at?: string | null;
  collected_at?: string | null;
};

/** Última posição do pedido no laboratório externo, como vem das consultas automáticas. */
export type SupplierPosition = { stage: string | null; collectedAt: string; step?: string | null; dispatchedAt?: string | null };

export type LensProgress = { percent: number | null; label: string; ready: boolean; transit: boolean };

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Da etapa mais adiantada para a mais inicial: vale a primeira que combinar. */
const STEPS: [RegExp, number][] = [
  [/^(expedicao|faturamento|emissao de romaneio|pedido pronto)/, 100],
  [/^em distribuicao/, 90],
  [/^(saida coating|termino tratamento ar|termino de coloracao)/, 85],
  [/^(anti ?-?reflexo|inicio tratamento ar|forno)/, 75],
  [/^(termino coating|termino hc|entrada coloracao)/, 70],
  [/^(inicio coating|inicio hc|antirrisco)/, 65],
  [/^termino digital/, 60],
  [/^(inicio digital|digital|promapper|surfacagem)/, 55],
  [/^termino separacao/, 50],
  [/^(inicio separacao|pedido entregue para o estoque|estoque|em producao)/, 40],
  [/^enviado para o calculo/, 30],
  [/^(aprovado financeiro|em ?aprovacao|impressao)/, 20],
  [/^(entrada na empresa|pedido realizado)/, 10],
];
const percentOf = (value?: string | null) => (value ? STEPS.find(([pattern]) => pattern.test(plain(value)))?.[1] ?? null : null);

/** null = laboratório ainda não consultado. Etapa desconhecida aparece pelo nome, sem inventar percentual. */
export function lensProgress(lab: LabStatus | null | undefined): LensProgress | null {
  const step = lab?.step?.trim() || null;
  const stage = lab?.stage?.trim() || null;
  if (!lab || !(step || stage || lab.dispatched_at)) return null;
  if (lab.dispatched_at || /^emissao de romaneio/.test(plain(step ?? ""))) return { percent: 100, label: "Lente pronta · em percurso", ready: true, transit: true };
  const known = percentOf(step) ?? percentOf(stage);
  if (known === 100) return { percent: 100, label: "Lente pronta", ready: true, transit: false };
  return { percent: known, label: (percentOf(step) == null ? stage ?? step : step)!, ready: false, transit: false };
}

export function positionProgress(position: SupplierPosition | null | undefined) {
  return lensProgress(position ? { stage: position.stage, step: position.step, dispatched_at: position.dispatchedAt } : null);
}

/** O laboratório já expediu e a lente ainda não foi recebida aqui. */
export const inTransit = (position: SupplierPosition | null | undefined) => Boolean(positionProgress(position)?.transit);
