"use server";

import { revalidatePath } from "next/cache";
import { CAMPAIGNS, STATUS_ORDER, type OutreachStatus } from "@/lib/domain/outreach";
import { can } from "@/lib/domain/permissions";
import { createClient } from "@/lib/supabase/server";
import type { SaleKind, SheetTotals } from "@/lib/domain/outreach-board";
import { managerToken } from "./manager";
import { loadSellerOutreachState, outreachError, outreachIpHash, type SellerMe, type SellerOutreachState } from "./outreach";
import { sellerSession } from "./seller-session";
import { requireProfile } from "./session";

// Telefone e planilha nunca são gravados. Nome e texto só de quem recebeu mensagem, por 30 dias, para a gestão acompanhar.
// O telefone vai só para o banco calcular o código embaralhado; o número não é guardado.

type Result<T = undefined> = { ok: true; message: string; data?: T } | { ok: false; message: string };
const PHONE = /^55\d{10,11}$/;
const cents = (value: number) => Math.round(value * 100) / 100;

// O cookie da gerente só existe em /gerente. Lá, quem envia é o marketing; o banco recusa a sessão da gerente.
async function senderSession() {
  const token = await managerToken();
  return token ? { token, error: null } : sellerSession();
}

async function seller() {
  const session = await senderSession();
  if (session.error) return { error: session.error } as const;
  return { token: session.token, supabase: await createClient(), ip: await outreachIpHash() } as const;
}

/** Quem da planilha de hoje já recebeu mensagem antes (por telefone). */
export async function outreachContacts(phones: string[]): Promise<Result<SellerOutreachState>> {
  const session = await senderSession();
  if (session.error) return { ok: false, message: session.error };
  const { data, error } = await loadSellerOutreachState(session.token, phones.filter((phone) => PHONE.test(phone)));
  if (!data) return { ok: false, message: error ?? "Não foi possível carregar agora." };
  return { ok: true, message: "", data };
}

/** Resumo da planilha: só quantidades e valor total, sem nomes. */
export async function registerSheetSummary(summary: { customers: number; whatsapp: number; total: number; stopped: number } & SheetTotals): Promise<Result> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  const { error } = await ctx.supabase.rpc("seller_outreach_summary", {
    p_token: ctx.token, p_ip_hash: ctx.ip,
    p_data: {
      customers: Math.round(summary.customers), whatsapp: Math.round(summary.whatsapp), total: cents(summary.total), stopped: Math.round(summary.stopped),
      recent_customers: Math.round(summary.recent_customers), recent_total: cents(summary.recent_total),
      potential_customers: Math.round(summary.potential_customers), potential_total: cents(summary.potential_total),
      by_year: Object.fromEntries(Object.entries(summary.by_year).map(([year, row]) => [year, { customers: row.customers, total: cents(row.total) }])),
    },
  });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível registrar a planilha.") };
  return { ok: true, message: "" };
}

export async function markCustomerSent(phone: string, customer: string, message: string): Promise<Result<{ sent_today: number; daily_ideal: number; daily_max: number }>> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  if (!PHONE.test(phone)) return { ok: false, message: "Telefone de WhatsApp inválido." };
  const { data, error } = await ctx.supabase.rpc("seller_outreach_sent_message", { p_token: ctx.token, p_ip_hash: ctx.ip, p_phone: phone, p_customer: String(customer).slice(0, 120), p_message: String(message).slice(0, 2000) });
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

/** Marca que comprou e registra o valor. A venda guarda vendedora, dia, tipo e valores; não guarda de qual cliente foi. */
export async function registerSale(phone: string, kind: SaleKind, amount: number, previous: number | null): Promise<Result<SellerMe>> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  if (!PHONE.test(phone) || !Number.isFinite(amount) || amount <= 0) return { ok: false, message: "Valor da venda inválido." };
  const { data, error } = await ctx.supabase.rpc("seller_outreach_sale", { p_token: ctx.token, p_ip_hash: ctx.ip, p_phone: phone, p_kind: kind, p_amount: cents(amount), p_previous: previous ? cents(previous) : null });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível registrar a venda. Tente de novo.") };
  return { ok: true, message: "Venda registrada.", data: data as SellerMe };
}

export async function removeSale(id: string): Promise<Result<SellerMe>> {
  const ctx = await seller();
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Entre novamente." };
  const { data, error } = await ctx.supabase.rpc("seller_outreach_sale_delete", { p_token: ctx.token, p_ip_hash: ctx.ip, p_id: id });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível apagar. Tente de novo.") };
  return { ok: true, message: "Venda apagada.", data: data as SellerMe };
}

// Metas e fotos: o banco confere se é o dono (login do painel) ou a gerente (sessão dela).
export async function saveSellerGoal(sellerId: string, otica: number | null, joia: number | null): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("outreach_goal_save", { p_token: (await managerToken()) ?? null, p_seller: sellerId, p_otica: otica, p_joia: joia });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível salvar a meta.") };
  revalidatePath("/vendedores/clientes");
  revalidatePath("/gerente/clientes");
  return { ok: true, message: "Meta salva." };
}

export async function saveSellerPhoto(sellerId: string, image: string | null): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("outreach_photo_save", { p_token: (await managerToken()) ?? null, p_seller: sellerId, p_image: image });
  if (error) return { ok: false, message: outreachError(error, "Não foi possível salvar a foto.") };
  revalidatePath("/vendedores/clientes");
  revalidatePath("/gerente/clientes");
  return { ok: true, message: image ? "Foto salva." : "Foto removida." };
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
  const { error: yearError } = await supabase.rpc("outreach_recent_year_save", { p_year: Number(formData.get("recent_year")) });
  if (yearError) return { ok: false, message: outreachError(yearError, "A campanha foi salva, mas o ano de compra recente não.") };
  revalidatePath("/vendedores/clientes");
  return { ok: true, message: "Campanha salva. As vendedoras já recebem as mensagens novas." };
}
