"use server";

import { revalidatePath } from "next/cache";
import type { SheetCustomer } from "@/lib/domain/customer-sheet";
import { CAMPAIGNS, STATUS_ORDER, type OutreachStatus } from "@/lib/domain/outreach";
import { can } from "@/lib/domain/permissions";
import { createClient } from "@/lib/supabase/server";
import { outreachError, outreachIpHash } from "./outreach";
import { sellerSession } from "./seller-session";
import { requireProfile } from "./session";

type Result<T = undefined> = { ok: true; message: string; data?: T } | { ok: false; message: string };

async function seller() {
  const session = await sellerSession();
  if (session.error) return { error: session.error } as const;
  return { token: session.token, supabase: await createClient(), ip: await outreachIpHash() } as const;
}

export async function importSellerCustomers(rows: SheetCustomer[]): Promise<Result<{ total: number; new: number }>> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  if (!Array.isArray(rows) || !rows.length) return { ok: false, message: "A planilha não tem clientes." };
  const { data, error } = await ctx.supabase.rpc("seller_customers_import", { p_token: ctx.token, p_ip_hash: ctx.ip, p_rows: rows.slice(0, 5000) });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível guardar a planilha. Tente de novo.") };
  revalidatePath("/vendedor/clientes");
  const result = data as { total: number; new: number };
  return { ok: true, message: `${result.total} clientes carregados${result.new ? ` (${result.new} novos)` : ""}. O acompanhamento já feito foi mantido.`, data: result };
}

export async function markCustomerSent(id: string): Promise<Result<{ sent_today: number; daily_ideal: number; daily_max: number }>> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  const { data, error } = await ctx.supabase.rpc("seller_customer_sent", { p_token: ctx.token, p_ip_hash: ctx.ip, p_id: id });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível registrar o envio. Tente de novo.") };
  return { ok: true, message: "Envio registrado.", data: data as { sent_today: number; daily_ideal: number; daily_max: number } };
}

export async function updateCustomer(id: string, status: OutreachStatus | null, note: string | null): Promise<Result> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  if (status && !STATUS_ORDER.includes(status)) return { ok: false, message: "Situação inválida." };
  const { error } = await ctx.supabase.rpc("seller_customer_update", { p_token: ctx.token, p_ip_hash: ctx.ip, p_id: id, p_status: status, p_note: note });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível salvar. Tente de novo.") };
  return { ok: true, message: "Salvo." };
}

export async function saveOutreachSettings(formData: FormData): Promise<Result> {
  const { role } = await requireProfile();
  if (!can(role, "portal.manage")) return { ok: false, message: "Apenas gestor ou administrador muda a campanha." };
  const campaign = String(formData.get("campaign") ?? "");
  if (!(campaign in CAMPAIGNS)) return { ok: false, message: "Campanha inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("outreach_settings_save", {
    p_campaign: campaign,
    p_promo: String(formData.get("promo") ?? ""),
    p_store_label: String(formData.get("store_label") ?? ""),
    p_ideal: Number(formData.get("daily_ideal") ?? 9),
    p_max: Number(formData.get("daily_max") ?? 19),
    p_gap: Number(formData.get("gap_seconds") ?? 90),
  });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível salvar a campanha.") };
  revalidatePath("/vendedores/clientes");
  return { ok: true, message: "Campanha salva. As vendedoras já recebem as mensagens novas." };
}
