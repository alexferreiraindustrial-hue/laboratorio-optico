import type { LabStatus } from "@/lib/domain/lens-progress";
import { createHash } from "crypto";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type PortalOrder = {
  id: string;
  number: string;
  client_name: string;
  external_order_id: string | null;
  seller_name: string | null;
  store_name: string | null;
  entered_at: string;
  due_at: string | null;
  completed_at?: string | null;
  moved_at?: string | null;
  external_moved_at?: string | null;
  delivered_at?: string | null;
  status: string;
  late: boolean;
  priority?: string | null;
  frame_state?: string | null;
  lens_arrived_at?: string | null;
  lens_expected_at?: string | null;
  supplier_ref?: string | null;
  lab?: LabStatus | null;
  medical_review_required?: boolean | null;
  medical_review_approved_at?: string | null;
  assistance_kind?: string | null;
  followup_reason?: string | null;
  followup_note?: string | null;
  followup_since?: string | null;
};

export type PortalSupplier = {
  provider?: string;
  order_ref?: string;
  shipment_number?: string;
  collected_at?: string;
  last_stage?: string;
  ordered_at?: string;
  expected_delivery?: string;
  dispatched_at?: string;
  invoiced_at?: string;
  observation?: string;
  products?: string[];
  history?: { local?: string; description?: string; date?: string; time?: string }[];
};

export type PortalDetail = {
  id: string;
  number: string;
  client_name: string;
  external_order_id: string | null;
  seller_name: string | null;
  store_name: string | null;
  entered_at: string;
  due_at: string | null;
  status: string;
  service_description: string;
  late: boolean;
  laboratory_name?: string | null;
  lens_supplier_ref?: string | null;
  lens_expected_at?: string | null;
  frame_state?: string | null;
  lens_arrived_at?: string | null;
  medical_review_required?: boolean | null;
  medical_review_approved_at?: string | null;
  assistance_kind?: string | null;
  assistance_origin_number?: string | null;
  followup_reason?: string | null;
  followup_note?: string | null;
  followup_since?: string | null;
  supplier?: PortalSupplier | null;
  history: { from_status: string | null; to_status: string; created_at: string }[];
  messages: {
    id: string;
    sender_kind: string;
    sender_label: string;
    body: string;
    status: string;
    created_at: string;
    reply_body: string | null;
    replied_at: string | null;
  }[];
};

async function ipHash() {
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || headerList.get("x-real-ip") || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export async function loginSellerApp(login: string, pin: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seller_app_login", {
    p_login: login.trim(),
    p_pin: pin,
    p_ip_hash: await ipHash(),
  });
  if (error || !data || typeof data !== "object") {
    const message = error?.message ?? "";
    if (message.includes("Muitas tentativas")) return { ok: false as const, message: "Muitas tentativas. Aguarde alguns minutos." };
    return { ok: false as const, message: "Código ou senha inválidos." };
  }
  const row = data as { token?: string; name?: string };
  if (!row.token) return { ok: false as const, message: "Código ou senha inválidos." };
  return { ok: true as const, token: row.token, name: row.name ?? "Vendedor", kind: "vendedor" as const };
}

export async function portalContextError(error: { message: string } | null) {
  const message = error?.message ?? "";
  if (message.includes("revogado")) return "Este link foi revogado.";
  if (message.includes("Muitas tentativas")) return "Muitas tentativas. Aguarde alguns minutos.";
  if (message.includes("inválido") || message.includes("não encontrada")) return message;
  return "Não foi possível consultar o acompanhamento.";
}

export async function loadPortalOrders(
  token: string,
  filters: {
    q?: string;
    seller?: string;
    status?: string;
    from?: string;
    to?: string;
    late?: string;
    ready?: string;
  },
) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_orders", {
    p_token: token,
    p_ip_hash: await ipHash(),
    p_query: filters.q ?? "",
    p_seller_id: filters.seller || null,
    p_status: filters.status ?? "",
    p_from: filters.from || null,
    p_to: filters.to || null,
    p_late: filters.late === "1",
    p_ready: filters.ready === "1",
  });
  let orders = (data ?? []) as PortalOrder[];
  if (orders.length) {
    // Dados extras (acompanhamento, médico) e OS em off escondidas.
    const extra = await supabase.rpc("portal_orders_tracking", { p_token: token, p_ip_hash: await ipHash(), p_ids: orders.map((order) => order.id) });
    if (!extra.error && Array.isArray(extra.data)) {
      const byId = new Map<string, Record<string, unknown>>();
      for (const item of extra.data as (Record<string, unknown> | { portal_orders_tracking: Record<string, unknown> })[]) {
        const row = ("portal_orders_tracking" in item ? item.portal_orders_tracking : item) as Record<string, unknown>;
        byId.set(String(row.id), row);
      }
      orders = orders.filter((order) => byId.get(order.id)?.hidden !== true).map((order) => {
        const rest = { ...(byId.get(order.id) ?? {}) };
        delete rest.hidden;
        return { ...order, ...rest } as PortalOrder;
      });
    } else {
      // Banco sem a função nova: filtro antigo de OS em off.
      const hidden = await supabase.rpc("portal_hidden_orders", { p_ids: orders.map((order) => order.id) });
      if (!hidden.error && Array.isArray(hidden.data) && hidden.data.length) {
        const off = new Set((hidden.data as (string | { portal_hidden_orders: string })[]).map((item) => (typeof item === "string" ? item : item.portal_hidden_orders)));
        orders = orders.filter((order) => !off.has(order.id));
      }
    }
  }
  return {
    orders,
    error: error ? await portalContextError(error) : null,
  };
}

export async function loadPortalIdentity(token: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_identity", {
    p_token: token,
    p_ip_hash: await ipHash(),
  });
  const row = (data ?? null) as { name?: string; kind?: string } | null;
  return { name: row?.name ?? "Acompanhamento", kind: row?.kind ?? null, error: error ? await portalContextError(error) : null };
}

export async function loadPortalSellers(token: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("portal_sellers", {
    p_token: token,
    p_ip_hash: await ipHash(),
  });
  return (data ?? []) as { id: string; name: string }[];
}

export async function loadPortalDetail(token: string, orderId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("portal_order_detail", {
    p_token: token,
    p_ip_hash: await ipHash(),
    p_order_id: orderId,
  });
  return {
    detail: (data ?? null) as PortalDetail | null,
    error: error ? await portalContextError(error) : null,
  };
}

export async function sendPortalMessage(token: string, orderId: string, body: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("portal_send_message", {
    p_token: token,
    p_ip_hash: await ipHash(),
    p_order_id: orderId,
    p_body: body,
  });
  if (error) return { ok: false as const, message: await portalContextError(error) };
  return { ok: true as const, message: "Recado enviado ao laboratório." };
}
