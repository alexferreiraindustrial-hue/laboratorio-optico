// Visão da gerente: quantos serviços cada vendedora tem em cada etapa.
import { atDoctor } from "./acompanhamento";
import { lensProgress, type LabStatus } from "./lens-progress";
import { drawerWaitingFrame, isLateOrder } from "./operations";
import { sellerStage, type SellerStageKey } from "./portal-stages";

/** "percurso": lente pronta no fornecedor, a caminho. "cliente": pronto na gaveta, só falta o cliente trazer a armação. */
export type ManagerStageKey = SellerStageKey | "percurso" | "cliente";
export const MANAGER_STAGES: ManagerStageKey[] = ["lentes", "percurso", "bancada", "conferencia", "cliente", "pronta"];
export const NO_SELLER = "sem";

type Row = {
  seller_id: string | null;
  seller_name: string | null;
  status: string;
  number: string;
  client_name: string;
  external_order_id: string | null;
  due_at: string | null;
  frame_state?: string | null;
  lens_arrived_at?: string | null;
  supplier_ref?: string | null;
  lab?: LabStatus | null;
  medical_review_required?: boolean | null;
  medical_review_approved_at?: string | null;
};

/** Pronta que ainda está no médico conta em Conferência / médico: não dá para retirar. */
export function managerStage(row: Row): ManagerStageKey {
  if (atDoctor(row)) return "conferencia";
  if (drawerWaitingFrame(row)) return "cliente";
  const stage = sellerStage(row.status);
  return stage === "lentes" && !row.lens_arrived_at && lensProgress(row.lab)?.ready ? "percurso" : stage;
}

/** O laboratório já fez a parte dele: pronta para retirar ou esperando a armação do cliente. */
export const isReady = (row: Row) => ["pronta", "cliente"].includes(managerStage(row));
export const isOpen = (row: Row) => !isReady(row) && !["entregue", "cancelada"].includes(managerStage(row));

/** Só é atraso o que depende do laboratório: esperar a armação, o médico ou a retirada não conta. */
export function managerLate(row: Row, now = new Date()) {
  return !atDoctor(row) && isLateOrder(row, now);
}

export type StageCounts = { total: number; production: number; ready: number; late: number; delivered: number; stages: Record<string, number> };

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
  const ready = stages.pronta + stages.cliente;
  return { total, production: total - ready, ready, late, delivered, stages };
}

export type ManagerSeller = { id: string; name: string; manager?: boolean };

/** Vendedoras ativas (mesmo sem serviço) e as antigas que ainda têm OS. Quem tem mais atraso vem primeiro. */
export function groupBySeller(sellers: ManagerSeller[], rows: Row[]) {
  const groups = new Map<string, ManagerSeller & { rows: Row[] }>();
  for (const seller of sellers) groups.set(seller.id, { ...seller, rows: [] });
  for (const row of rows) {
    const id = row.seller_id ?? NO_SELLER;
    if (!groups.has(id)) groups.set(id, { id, name: row.seller_id ? row.seller_name ?? "Vendedora" : "Sem vendedora", rows: [] });
    groups.get(id)!.rows.push(row);
  }
  return [...groups.values()]
    .map(({ id, name, manager, rows: own }) => ({ id, name, manager: Boolean(manager), counts: countStages(own) }))
    .sort((a, b) => b.counts.late - a.counts.late || b.counts.total - a.counts.total || a.name.localeCompare(b.name, "pt-BR"));
}

const dayKey = (time: number) => new Date(time).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export const DUE_GROUPS = [
  { key: "atrasadas", label: "Atrasadas" },
  { key: "hoje", label: "Vencem hoje" },
  { key: "amanha", label: "Vencem amanhã" },
  { key: "semana", label: "Próximos 7 dias" },
  { key: "depois", label: "Mais para frente" },
  { key: "medico", label: "No médico" },
  { key: "sem_prazo", label: "Sem prazo" },
] as const;

/** Em qual grupo de prazo o serviço aparece; null quando já está pronto ou encerrado. */
export function dueGroup(row: Row, now = new Date()): (typeof DUE_GROUPS)[number]["key"] | null {
  if (!isOpen(row)) return null;
  if (atDoctor(row)) return "medico";
  if (!row.due_at) return "sem_prazo";
  if (managerLate(row, now)) return "atrasadas";
  const due = dayKey(Date.parse(row.due_at));
  const ahead = (days: number) => dayKey(now.getTime() + days * 864e5);
  if (due === ahead(0)) return "hoje";
  if (due === ahead(1)) return "amanha";
  return due <= ahead(7) ? "semana" : "depois";
}

const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const MANAGER_VIEWS = [
  { key: "vendedoras", label: "Vendedoras" },
  { key: "etapas", label: "Etapas" },
  { key: "prazos", label: "Prazos" },
  { key: "assistencias", label: "Assistências" },
] as const;

/** ver = visualização, modo = "lista" ou cartões, v = vendedora, etapa = etapa do laboratório (ou producao / prontas / atrasadas), q = busca. */
export type ManagerFilters = { ver?: string; modo?: string; v?: string; etapa?: string; q?: string };
const KEYS = ["ver", "modo", "v", "etapa", "q"] as const;

export function managerQuery(filters: ManagerFilters) {
  const params = new URLSearchParams();
  for (const key of KEYS) if (filters[key]) params.set(key, filters[key]);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Lê os filtros do endereço; valor repetido usa o primeiro. */
export function managerFilters(params: Record<string, string | string[] | undefined>): ManagerFilters {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return Object.fromEntries(KEYS.map((key) => [key, one(params[key])]));
}

function matchesStage(row: Row, etapa: string) {
  if (etapa === "atrasadas") return managerLate(row);
  if (etapa === "producao") return isOpen(row);
  if (etapa === "prontas") return isReady(row);
  return managerStage(row) === etapa;
}

export function filterManagerOrders<T extends Row>(rows: T[], filters: ManagerFilters): T[] {
  const term = plain(filters.q?.trim() ?? "");
  return rows.filter((row) => {
    if (filters.v && (row.seller_id ?? NO_SELLER) !== filters.v) return false;
    if (filters.etapa && !matchesStage(row, filters.etapa)) return false;
    return !term || [row.number, row.client_name, row.external_order_id, row.supplier_ref].some((value) => value && plain(value).includes(term));
  });
}
