// Histórico de pedidos antigos dos fornecedores: consulta para garantia, sem valores.

export type HistoryRow = {
  provider: "essilor-grown" | "zeiss";
  supplier_id: string;
  os_number: string | null;
  account: string | null;
  ordered_on: string;
  client_name: string | null;
  doctor: string | null;
  lenses: string;
  invoice_number: string | null;
  data: HistoryData;
};

export type HistoryData = {
  produtos?: { code: string | null; description: string | null; quantity: string | null }[];
  receita?: Partial<Record<"OD" | "OE", Record<string, string>>>;
  armacao?: Record<string, string>;
  romaneio?: string | null;
  faturamento?: string | null;
  expedicao?: string | null;
  tipo?: string | null;
  obs?: string | null;
  historico?: { description: string | null; date_raw: string | null }[];
};

export const PROVIDER_LABEL: Record<HistoryRow["provider"], string> = { "essilor-grown": "Grown", zeiss: "Zeiss" };

/** Mesma regra do banco: nada de valor, preço ou custo. */
export const FINANCIAL = /([$€£¥]|\b(BRL|preços?|precos?|valor(es)?|custos?|descontos?|subtotal|boleto|parcelas?|comissão|comissao)\b)/i;

export function hasFinancial(value: unknown) {
  return FINANCIAL.test(JSON.stringify(value));
}

/** Confere um pedido antes de enviar. Devolve o problema ou null. */
export function checkRow(row: Partial<HistoryRow>): string | null {
  if (row.provider !== "essilor-grown" && row.provider !== "zeiss") return "fornecedor inválido";
  if (!row.supplier_id?.trim()) return "sem número do pedido";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.ordered_on ?? "")) return "sem data do pedido";
  if (hasFinancial(row)) return "tem valor";
  return null;
}

export function chunks<T>(items: T[], size = 300) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Texto da busca: número (OS, pedido, nota) ou nome do cliente. */
export function parseSearch(raw: string) {
  const text = raw.replace(/\s+/g, " ").trim().slice(0, 80);
  if (text.length < 3) return null;
  const digits = text.replace(/\D/g, "");
  // Código com número (OS 485923, OE485923, 1019R, nota 871554.8): busca por número, não por nome.
  const numeric = digits.length >= 3 && (/^[\d.\s/-]+$/.test(text) || (!text.includes(" ") && digits.length >= text.length / 2));
  const number = text.replace(/[^\d.-]/g, "").replace(/^[.-]+|[.-]+$/g, "");
  return { text, numeric, number, digits };
}

/** "2025-01-04" vira "04/01/2025", sem passar por fuso. */
export function dayLabel(value: string) {
  const [y, m, d] = value.split("-");
  return d && m && y ? `${d}/${m}/${y}` : value;
}

const EYE_FIELDS: [string, string][] = [
  ["longeEsferico", "Esf."], ["longeCilindrico", "Cil."], ["longeEixo", "Eixo"], ["adicao", "Adição"],
  ["dnp", "DNP"], ["altura", "Altura"],
];

export function prescriptionLine(eye: Record<string, string> | undefined) {
  if (!eye) return null;
  const parts = EYE_FIELDS.filter(([key]) => eye[key]).map(([key, label]) => `${label} ${eye[key]}`);
  return parts.length ? parts.join(" · ") : null;
}
