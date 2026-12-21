"use server";

import { revalidatePath } from "next/cache";
import { CAMPAIGNS, STATUS_ORDER, type OutreachStatus } from "@/lib/domain/outreach";
import { can } from "@/lib/domain/permissions";
import { createClient } from "@/lib/supabase/server";
import { loadSellerOutreachState, outreachError, outreachIpHash, type SellerOutreachState } from "./outreach";
import { sellerSession } from "./seller-session";
import { requireProfile } from "./session";

// Nenhuma destas ações grava nome, telefone ou valor de cliente.
// O telefone vai só para o banco calcular o código embaralhado; o número não é guardado.

type Result<T = undefined> = { ok: true; message: string; data?: T } | { ok: false; message: string };
const PHONE = /^55\d{10,11}$/;

async function seller() {
  const session = await sellerSession();
  if (session.error) return { error: session.error } as const;
  return { token: session.token, supabase: await createClient(), ip: await outreachIpHash() } as const;
}

/** Quem da planilha de hoje já recebeu mensagem antes (por telefone). */
export async function outreachContacts(phones: string[]): Promise<Result<SellerOutreachState>> {
  const session = await sellerSession();
  if (session.error) return { ok: false, message: session.error };
  const { data, error } = await loadSellerOutreachState(session.token, phones.filter((phone) => PHONE.test(phone)));
  if (!data) return { ok: false, message: error ?? "Não foi possível carregar agora." };
  return { ok: true, message: "", data };
}

/** Resumo da planilha: só quantidades e valor total, sem nomes. */
export async function registerSheetSummary(summary: { customers: number; whatsapp: number; total: number; stopped: number }): Promise<Result> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  const { error } = await ctx.supabase.rpc("seller_outreach_upload", {
    p_token: ctx.token, p_ip_hash: ctx.ip,
    p_customers: Math.round(summary.customers), p_whatsapp: Math.round(summary.whatsapp), p_total: Math.round(summary.total * 100) / 100, p_stopped: Math.round(summary.stopped),
  });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível registrar a planilha.") };
  return { ok: true, message: "" };
}

export async function markCustomerSent(phone: string): Promise<Result<{ sent_today: number; daily_ideal: number; daily_max: number }>> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  if (!PHONE.test(phone)) return { ok: false, message: "Telefone de WhatsApp inválido." };
  const { data, error } = await ctx.supabase.rpc("seller_outreach_sent", { p_token: ctx.token, p_ip_hash: ctx.ip, p_phone: phone });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível registrar o envio. Tente de novo.") };
  return { ok: true, message: "Envio registrado.", data: data as { sent_today: number; daily_ideal: number; daily_max: number } };
}

export async function markCustomerStatus(phone: string, status: OutreachStatus): Promise<Result> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  if (!PHONE.test(phone) || status === "semzap" || !STATUS_ORDER.includes(status)) return { ok: false, message: "Situação inválida." };
  const { error } = await ctx.supabase.rpc("seller_outreach_status", { p_token: ctx.token, p_ip_hash: ctx.ip, p_phone: phone, p_status: status });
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
