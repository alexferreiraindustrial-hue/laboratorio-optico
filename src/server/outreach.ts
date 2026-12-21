import "server-only";
import { createHash } from "crypto";
import { headers } from "next/headers";
import type { OutreachCustomer, OutreachSettings } from "@/lib/domain/outreach";
import { createClient } from "@/lib/supabase/server";
import { managerToken } from "./manager";

export type SellerOutreach = {
  settings: OutreachSettings;
  today: string;
  last_sent_at: string | null;
  days: Record<string, number>;
  customers: OutreachCustomer[];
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
  const known = ["Limite de", "Espere um pouco", "não tem WhatsApp", "pediu para não receber", "Muitas tentativas", "não tem clientes", "clientes demais", "Cliente não encontrado", "revogado", "não é de um vendedor", "Apenas gestor", "O ideal deve", "Campanha inválida"];
  const hit = known.find((part) => message.includes(part));
  return hit ? message.replace(/^.*?ERROR:\s*/, "") : fallback;
}

export async function loadSellerOutreach(token: string): Promise<{ data: SellerOutreach | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seller_customers_list", { p_token: token, p_ip_hash: await outreachIpHash() });
  if (error) return { data: null, error: outreachError(error, "Não foi possível carregar os seus clientes agora. Tente de novo em instantes.") };
  return { data: data as SellerOutreach, error: null };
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
