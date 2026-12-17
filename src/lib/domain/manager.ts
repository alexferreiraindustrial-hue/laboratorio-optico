// Visão da gerente: quantos serviços cada vendedora tem em cada etapa.
import { atDoctor } from "./acompanhamento";
import { sellerStage, type SellerStageKey } from "./portal-stages";

export const MANAGER_STAGES: SellerStageKey[] = ["lentes", "fila", "bancada", "conferencia", "pronta"];
export const NO_SELLER = "sem";

type Row = {
  seller_id: string | null;
  seller_name: string | null;
  status: string;
  late: boolean;
  number: string;
  client_name: string;
  external_order_id: string | null;
  supplier_ref?: string | null;
  medical_review_required?: boolean | null;
  medical_review_approved_at?: string | null;
};

/** Pronta que ainda está no médico conta em Conferência / médico: não dá para retirar. */
export function managerStage(row: Row): SellerStageKey {
  return atDoctor(row) ? "conferencia" : sellerStage(row.status);
}

/** Pronta na gaveta não é atraso do laboratório, só espera a retirada. */
export function managerLate(row: Row) {
  return row.late && !["pronta", "entregue", "cancelada"].includes(managerStage(row));
}

export type StageCounts = { total: number; production: number; late: number; delivered: number; stages: Record<string, number> };

export function countStages(rows: Row[]): StageCounts {
  const stages: Record<string, number> = Object.fromEntries(MANAGER_STAGES.map((key) => [key, 0]));
  let late = 0;
  let delivered = 0;
  for (const row of rows) {
    const stage = managerStage(row);
    if (stage === "entregue") delivered += 1;
    else if (stage in stages) stages[stage] += 1;
    if (managerLate(row)) late += 1;
  }
  const total = MANAGER_STAGES.reduce((sum, key) => sum + stages[key], 0);
  return { total, production: total - stages.pronta, late, delivered, stages };
}

/** Vendedoras ativas (mesmo sem serviço) e as antigas que ainda têm OS. Quem tem mais atraso vem primeiro. */
export function groupBySeller(sellers: { id: string; name: string }[], rows: Row[]) {
  const groups = new Map<string, { id: string; name: string; rows: Row[] }>();
  for (const seller of sellers) groups.set(seller.id, { ...seller, rows: [] });
  for (const row of rows) {
    const id = row.seller_id ?? NO_SELLER;
    if (!groups.has(id)) groups.set(id, { id, name: row.seller_id ? row.seller_name ?? "Vendedora" : "Sem vendedora", rows: [] });
    groups.get(id)!.rows.push(row);
  }
  return [...groups.values()]
    .map(({ id, name, rows: own }) => ({ id, name, counts: countStages(own) }))
    .sort((a, b) => b.counts.late - a.counts.late || b.counts.total - a.counts.total || a.name.localeCompare(b.name, "pt-BR"));
}

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** v = vendedora, etapa = etapa do laboratório (ou producao / atrasadas), q = busca. */
export type ManagerFilters = { v?: string; etapa?: string; q?: string };

export function managerQuery(filters: ManagerFilters) {
  const params = new URLSearchParams();
  for (const key of ["v", "etapa", "q"] as const) if (filters[key]) params.set(key, filters[key]);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Lê os filtros do endereço; valor repetido usa o primeiro. */
export function managerFilters(params: Record<string, string | string[] | undefined>): ManagerFilters {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return { v: one(params.v), etapa: one(params.etapa), q: one(params.q) };
}

function matchesStage(row: Row, etapa: string) {
  if (etapa === "atrasadas") return managerLate(row);
  const stage = managerStage(row);
  if (etapa === "producao") return !["pronta", "entregue", "cancelada"].includes(stage);
  return stage === etapa;
}

export function filterManagerOrders<T extends Row>(rows: T[], filters: ManagerFilters): T[] {
  const term = plain(filters.q?.trim() ?? "");
  return rows.filter((row) => {
    if (filters.v && (row.seller_id ?? NO_SELLER) !== filters.v) return false;
    if (filters.etapa && !matchesStage(row, filters.etapa)) return false;
    return !term || [row.number, row.client_name, row.external_order_id, row.supplier_ref].some((value) => value && plain(value).includes(term));
  });
}
