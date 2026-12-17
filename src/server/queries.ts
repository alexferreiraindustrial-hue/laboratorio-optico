import { drawerWaitingFrame } from "@/lib/domain/operations";
import { cache } from "react";
import type { OrderStatus } from "@/lib/domain/constants";
import type { Laboratory, OrderRow, Seller, SellerStoreLink, Store } from "@/lib/types";
import { loadSupplierPositions } from "./supplier-orders";
import { requireProfile } from "./session";

export type OrderFilters = {
  q?: string;
  status?: string;
  laboratory?: string;
  seller?: string;
  urgency?: string;
  from?: string;
  to?: string;
  sort?: string;
  page?: string;
  view?: string;
  tab?: string;
  os?: string;
};

export const ORDER_TABS = ["andamento", "atrasadas", "ocorrencia", "prontas", "encerradas", "todas"] as const;
export type OrderTab = (typeof ORDER_TABS)[number];

export const ORDER_TAB_LABEL: Record<OrderTab, string> = {
  andamento: "Em andamento",
  atrasadas: "Atrasadas",
  ocorrencia: "Com ocorrência",
  prontas: "Prontas",
  encerradas: "Encerradas",
  todas: "Todas",
};

const IN_PROGRESS: OrderStatus[] = ["aguardando_lentes", "aguardando_montagem", "em_montagem", "em_correcao", "em_conferencia", "pronto"];

const TAB_FILTERS: Record<OrderTab, OrderStatus[] | null> = {
  andamento: IN_PROGRESS,
  atrasadas: IN_PROGRESS.filter((status) => status !== "pronto"),
  ocorrencia: null,
  prontas: ["pronto"],
  encerradas: ["entregue", "cancelado"],
  todas: null,
};

export function isOrderTab(value: string): value is OrderTab {
  return (ORDER_TABS as readonly string[]).includes(value);
}

async function openOccurrenceOrderIds() {
  const { supabase } = await requireProfile();
  const { data } = await supabase.from("quality_occurrences").select("order_id").in("status", ["aberta", "em_tratamento"]);
  return [...new Set((data ?? []).map((row) => row.order_id as string))];
}

export async function loadOrderTabCounts() {
  const { supabase } = await requireProfile();
  const ids = await openOccurrenceOrderIds();
  const base = () => supabase.from("orders_enriched").select("id", { count: "exact", head: true });
  const [andamento, atrasadas, noMedico, vtaGaveta, ocorrencia, prontas, encerradas, todas] = await Promise.all([
    base().in("status", IN_PROGRESS),
    base().in("status", TAB_FILTERS.atrasadas!).lt("due_at", new Date().toISOString()),
    // No médico: já está pronta, só falta a conferência do médico. Não conta como atrasada.
    supabase.from("service_orders").select("id", { count: "exact", head: true }).eq("status", "em_conferencia").eq("medical_review_required", true).is("medical_review_approved_at", null).is("audit_off_at", null).lt("due_at", new Date().toISOString()),
    // VTA com a lente na gaveta: não conta como atrasada
    supabase.from("service_orders").select("id", { count: "exact", head: true }).eq("status", "aguardando_lentes").eq("frame_state", "vta").not("lens_arrived_at", "is", null).is("audit_off_at", null).lt("due_at", new Date().toISOString()),
    ids.length ? base().in("id", ids) : Promise.resolve({ count: 0 }),
    base().eq("status", "pronto"),
    base().in("status", ["entregue", "cancelado"]),
    base(),
  ]);
  return {
    andamento: andamento.count ?? 0,
    atrasadas: Math.max(0, (atrasadas.count ?? 0) - (vtaGaveta.error ? 0 : vtaGaveta.count ?? 0) - (noMedico.error ? 0 : noMedico.count ?? 0)),
    ocorrencia: ocorrencia.count ?? 0,
    prontas: prontas.count ?? 0,
    encerradas: encerradas.count ?? 0,
    todas: todas.count ?? 0,
  } satisfies Record<OrderTab, number>;
}

/** Quantas das 5 etapas de montagem cada OS já concluiu. */
export async function stepsDoneByOrder(ids: string[]) {
  const map = new Map<string, number>();
  if (ids.length === 0) return map;
  const { supabase } = await requireProfile();
  for (let index = 0; index < ids.length; index += 150) {
    const { data } = await supabase
      .from("assembly_steps")
      .select("order_id")
      .eq("status", "concluida")
      .in("order_id", ids.slice(index, index + 150));
    for (const row of data ?? []) map.set(row.order_id as string, (map.get(row.order_id as string) ?? 0) + 1);
  }
  return map;
}

function clean(value?: string) {
  return (value ?? "").replace(/[%_,]/g, " ").trim();
}

export const loadCatalogs = cache(async function loadCatalogs() {
  const { supabase } = await requireProfile();
  const [labs, sellers, settings, stores, links] = await Promise.all([
    supabase.from("laboratories").select("id, name, code, color, active, notes").order("name"),
    supabase.from("sellers").select("id, name, active, notes, public_code, phone, whatsapp, email, quick_code, is_manager").order("name"),
    supabase.from("system_settings").select("key, value"),
    supabase.from("stores").select("id, public_code, trade_name, legal_name, cnpj, contact_name, phone, whatsapp, email, address, notes, active, quick_code").order("trade_name"),
    supabase.from("seller_stores").select("seller_id, store_id"),
  ]);
  return {
    laboratories: (labs.data ?? []) as Laboratory[],
    sellers: (sellers.data ?? []) as Seller[],
    stores: (stores.data ?? []) as Store[],
    sellerLinks: (links.data ?? []) as SellerStoreLink[],
    settings: Object.fromEntries((settings.data ?? []).map((item) => [item.key, item.value])) as Record<string, Record<string, unknown>>,
    errors: [labs.error?.message, sellers.error?.message, settings.error?.message, stores.error?.message, links.error?.message].filter(Boolean),
  };
});

/** WhatsApp do cliente de cada OS (campo novo, fora da visão orders_enriched). */
export async function clientPhones(ids: string[]) {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const { supabase } = await requireProfile();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from("service_orders").select("id,client_phone").in("id", ids.slice(i, i + 150)).not("client_phone", "is", null);
    if (error) return map;
    for (const row of data ?? []) if (row.client_phone) map.set(row.id as string, row.client_phone as string);
  }
  return map;
}

/** Quais OS da lista estão em off (auditoria geral). */
async function offMarks(ids: string[]) {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const { supabase } = await requireProfile();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from("service_orders").select("id,audit_off_at").in("id", ids.slice(i, i + 150)).not("audit_off_at", "is", null);
    if (error) return map;
    for (const row of data ?? []) map.set(row.id as string, row.audit_off_at as string);
  }
  return map;
}

/** Etiqueta "Em acompanhamento" e VTA (armação do cliente) das OS da lista: colunas fora da visão orders_enriched. */
/** OS montadas que estão na conferência do médico (ainda sem retorno). Não contam como atrasadas. */
export async function doctorMarks(ids: string[]) {
  const set = new Set<string>();
  if (!ids.length) return set;
  const { supabase } = await requireProfile();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from("service_orders").select("id").in("id", ids.slice(i, i + 150))
      .eq("medical_review_required", true).is("medical_review_approved_at", null).in("status", ["em_conferencia", "pronto"]);
    if (error) return set;
    for (const row of data ?? []) set.add(row.id as string);
  }
  return set;
}

export async function followupMarks(ids: string[]) {
  const map = new Map<string, { reason: string | null; note: string | null; frame: string | null; lensArrived: string | null; medicalRequired?: boolean; medicalApproved?: string | null; medicalNote?: string | null; updatedAt?: string }>();
  if (!ids.length) return map;
  const { supabase } = await requireProfile();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase.from("service_orders").select("id,followup_reason,followup_note,frame_state,lens_arrived_at,medical_review_required,medical_review_approved_at,medical_review_note,updated_at").in("id", ids.slice(i, i + 150)).or("followup_reason.not.is.null,frame_state.eq.vta,medical_review_required.eq.true,medical_review_approved_at.not.is.null");
    if (error) {
      // banco sem a etiqueta: ainda traz o VTA
      const vta = await supabase.from("service_orders").select("id,frame_state,lens_arrived_at").in("id", ids.slice(i, i + 150)).eq("frame_state", "vta");
      for (const row of vta.data ?? []) map.set(row.id as string, { reason: null, note: null, frame: "vta", lensArrived: (row.lens_arrived_at as string | null) ?? null });
      continue;
    }
    for (const row of data ?? []) map.set(row.id as string, { reason: (row.followup_reason as string | null) ?? null, note: (row.followup_note as string | null) ?? null, medicalRequired: Boolean(row.medical_review_required), medicalApproved: row.medical_review_approved_at, medicalNote: row.medical_review_note, updatedAt: row.updated_at, frame: (row.frame_state as string | null) ?? null, lensArrived: (row.lens_arrived_at as string | null) ?? null });
  }
  return map;
}

export async function loadOrders(filters: OrderFilters, options?: { statuses?: OrderStatus[]; pageSize?: number }) {
  const { supabase } = await requireProfile();
  const pageSize = options?.pageSize ?? (filters.status ? 400 : 20);
  const page = Math.max(1, Number(filters.page ?? "1") || 1);
  const q = clean(filters.q);
  // Na busca, encontra também as OS em off (auditoria geral), que aparecem com a etiqueta "Em off".
  let query = supabase.from(q ? "orders_enriched_all" : "orders_enriched").select(
    "id, number, client_name, laboratory_id, laboratory_name, laboratory_color, seller_name, store_name, external_order_id, entered_at, due_at, status, urgency, lens_expected_at",
    { count: "exact" },
  );
  if (q) {
    query = query.or(
      `number.ilike.%${q}%,client_name.ilike.%${q}%,seller_name.ilike.%${q}%,laboratory_name.ilike.%${q}%,external_order_id.ilike.%${q}%,store_name.ilike.%${q}%`,
    );
  }
  if (filters.seller && /^[0-9a-f-]{36}$/i.test(filters.seller)) query = query.eq("seller_id", filters.seller);
  if (filters.status) query = filters.status === "em_montagem" ? query.in("status", ["em_montagem", "aguardando_montagem"]) : query.eq("status", filters.status);
  else if (filters.tab && isOrderTab(filters.tab)) {
    const tab = filters.tab as OrderTab;
    if (tab === "ocorrencia") {
      const ids = await openOccurrenceOrderIds();
      query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    }
    const statuses = TAB_FILTERS[tab];
    if (statuses) query = query.in("status", statuses);
    if (tab === "atrasadas") query = query.lt("due_at", new Date().toISOString());
  } else if (options?.statuses) query = query.in("status", options.statuses);
  if (filters.laboratory) query = query.eq("laboratory_id", filters.laboratory);
  if (filters.urgency) query = query.eq("urgency", filters.urgency);
  if (filters.from) query = query.gte("entered_at", `${filters.from}T00:00:00-03:00`);
  if (filters.to) query = query.lte("entered_at", `${filters.to}T23:59:59-03:00`);
  if (filters.sort === "entrada") query = query.order("entered_at", { ascending: false });
  else query = query.order("due_at", { ascending: true, nullsFirst: false }).order("entered_at", { ascending: true });

  if (filters.view === "kanban") query = query.limit(400);
  else query = query.range((page - 1) * pageSize, page * pageSize - 1);

  const { data, error, count } = await query;
  const rows = (data ?? []) as OrderRow[];
  const doctor = filters.tab === "atrasadas" ? await doctorMarks(rows.map((row) => row.id)) : new Set<string>();
  const [counts, phones, offs, follow, supplierPositions] = await Promise.all([stepsDoneByOrder(rows.map((row) => row.id)), clientPhones(rows.map((row) => row.id)), q ? offMarks(rows.map((row) => row.id)) : Promise.resolve(new Map<string, string>()), followupMarks(rows.map((row) => row.id)), loadSupplierPositions(supabase, rows.map(row => row.id))]);
  return {
    orders: rows
      .map((row) => {
        const mark = follow.get(row.id);
        const merged: OrderRow = { ...row, supplier_position: supplierPositions.get(row.id), medical_review_required: mark?.medicalRequired, medical_review_approved_at: mark?.medicalApproved, medical_review_note: mark?.medicalNote, updated_at: mark?.updatedAt ?? row.updated_at, steps_done: counts.get(row.id) ?? 0, client_phone: phones.get(row.id) ?? null, audit_off_at: offs.get(row.id) ?? null, followup_reason: mark?.reason ?? null, followup_note: mark?.note ?? null, frame_state: (mark?.frame as OrderRow["frame_state"]) ?? null, lens_arrived_at: row.lens_arrived_at ?? mark?.lensArrived ?? null };
        // VTA com a lente na gaveta: aguarda o cliente trazer a armação, não é atraso.
        return drawerWaitingFrame(merged) ? { ...merged, urgency: "cinza" as const } : merged;
      })
      .filter((row) => !(drawerWaitingFrame(row) && (filters.urgency === "vermelho" || filters.urgency === "amarelo" || filters.tab === "atrasadas")))
      .filter((row) => !doctor.has(row.id)),
    count: count ?? 0,
    page,
    pageSize,
    error: error?.message ?? null,
  };
}
