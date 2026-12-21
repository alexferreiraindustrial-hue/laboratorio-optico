import "server-only";
import { createHash } from "crypto";
import { headers } from "next/headers";
import type { OutreachSettings, OutreachStatus } from "@/lib/domain/outreach";
import { createClient } from "@/lib/supabase/server";
import { managerToken } from "./manager";

/** Estado do dia da vendedora. Não traz nenhum dado de cliente: só contagens e situações por telefone pedido. */
export type SellerOutreachState = {
  settings: OutreachSettings;
  today: string;
  last_sent_at: string | null;
  days: Record<string, number>;
  contacts: Record<string, { status: OutreachStatus; last_sent: string | null }>;
};

export type OutreachSellerRow = {
  id: string;
  name: string;
  customers: number;
  whatsapp: number;
  total: number;
  stopped: number;
  contacted: number;
  answered: number;
  coming: number;
  bought: number;
  optout: number;
  imported_at: string | null;
  days: Record<string, number>;
};

export type OutreachSummary = { settings: OutreachSettings; today: string; sellers: OutreachSellerRow[] };

export async function outreachIpHash() {
  const list = await headers();
  const ip = list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export function outreachError(error: { message: string } | null | undefined, fallback: string) {
  const message = error?.message ?? "";
  const known = ["Limite de", "Espere um pouco", "WhatsApp inválido", "pediu para não receber", "Muitas tentativas", "clientes demais", "revogado", "não é de um vendedor", "Apenas gestor", "O ideal deve", "Campanha inválida", "Situação inválida"];
  return known.some((part) => message.includes(part)) ? message.replace(/^.*?ERROR:\s*/, "") : fallback;
}

export async function loadSellerOutreachState(token: string, phones: string[] = []): Promise<{ data: SellerOutreachState | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seller_outreach_state", { p_token: token, p_ip_hash: await outreachIpHash(), p_phones: phones.slice(0, 5000) });
  if (error) return { data: null, error: outreachError(error, "Não foi possível carregar agora. Tente de novo em instantes.") };
  return { data: data as SellerOutreachState, error: null };
}

export async function loadOutreachOverview(): Promise<{ data: OutreachSummary | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outreach_overview");
  if (error) return { data: null, error: outreachError(error, "Não foi possível carregar os clientes das vendedoras.") };
  return { data: data as OutreachSummary, error: null };
}

export async function loadManagerOutreach(): Promise<{ data: OutreachSummary | null; error: string | null }> {
  const token = await managerToken();
  if (!token) return { data: null, error: "Entre novamente." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manager_outreach_overview", { p_token: token });
  if (error || !data) return { data: null, error: "Não foi possível carregar os clientes das vendedoras." };
  return { data: data as OutreachSummary, error: null };
}
