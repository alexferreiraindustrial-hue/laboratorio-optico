import "server-only";
import { createHash } from "crypto";
import { headers } from "next/headers";
import type { OutreachMark, OutreachSettings, OutreachStatus } from "@/lib/domain/outreach";
import { weekStart, type BoardSeller, type Goal, type SaleKind, type SalesSum } from "@/lib/domain/outreach-board";
import { createClient } from "@/lib/supabase/server";
import { managerToken } from "./manager";

/** O que o sistema lembra de um cliente (pelo telefone embaralhado): situação e dias em que recebeu mensagem. */
export type OutreachContact = { status: OutreachStatus; last_sent: string | null; sent_days?: string[]; status_day?: string | null };

/** Estado do dia da vendedora. Não traz nenhum dado de cliente: só contagens e situações por telefone pedido. */
export type SellerOutreachState = {
  settings: OutreachSettings;
  today: string;
  last_sent_at: string | null;
  days: Record<string, number>;
  contacts: Record<string, OutreachContact>;
  /** Quem mais já falou com o mesmo telefone: a vendedora vê o marketing; o marketing vê todas. */
  marks?: Record<string, OutreachMark[]>;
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

export type OutreachPeriodRow = {
  id: string;
  name: string;
  sent: number;
  reached: number;
  repeated: number;
  active_days: number;
  goal_days: number;
  answered: number;
  reached_answered: number;
  reached_bought: number;
  coming: number;
  bought: number;
  optout: number;
  last_sent_at: string | null;
  sheet_at: string | null;
};

export type OutreachPeriod = { from: string; to: string; days: number; sellers: OutreachPeriodRow[] };

export type OutreachSummary = { settings: OutreachSettings; today: string; sellers: OutreachSellerRow[]; period: OutreachPeriod; board: { month: string; week: string; sellers: BoardSeller[] } };

/** Área da própria vendedora: foto, meta da semana e vendas. A venda não diz de qual cliente foi. */
export type SellerSale = { id: string; kind: SaleKind; amount: number; previous: number | null; day: string };
export type SellerMe = { photo: string | null; goal: Goal; week: SalesSum; month: SalesSum; sales: SellerSale[] };

export const OUTREACH_PERIODS = { hoje: "Hoje", semana: "Esta semana", mes: "Este mês", "30d": "30 dias", tudo: "Tudo" } as const;
export type OutreachPeriodKey = keyof typeof OUTREACH_PERIODS;

/** Primeiro dia do período (horário de São Paulo). */
export function outreachPeriodStart(key: string | undefined): { key: OutreachPeriodKey; from: string } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const minus = (days: number) => { const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - days); return date.toISOString().slice(0, 10); };
  switch (key) {
    case "hoje": return { key, from: today };
    case "mes": return { key, from: `${today.slice(0, 8)}01` };
    case "30d": return { key, from: minus(29) };
    case "tudo": return { key, from: "2026-01-01" };
    default: return { key: "semana", from: weekStart(today) };
  }
}

export async function outreachIpHash() {
  const list = await headers();
  const ip = list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export function outreachError(error: { message: string } | null | undefined, fallback: string) {
  const message = error?.message ?? "";
  const known = ["Limite de", "Espere um pouco", "WhatsApp inválido", "pediu para não receber", "Muitas tentativas", "clientes demais", "revogado", "não é de um vendedor", "Apenas gestor", "O ideal deve", "Campanha inválida", "Situação inválida", "ótica ou joia", "Valor da", "Venda não encontrada", "Apenas a gestão", "Vendedora não encontrada", "Foto inválida", "Ano de compra"];
  return known.some((part) => message.includes(part)) ? message.replace(/^.*?ERROR:\s*/, "") : fallback;
}

export async function loadSellerOutreachState(token: string, phones: string[] = []): Promise<{ data: SellerOutreachState | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seller_outreach_state", { p_token: token, p_ip_hash: await outreachIpHash(), p_phones: phones.slice(0, 5000) });
  if (error) return { data: null, error: outreachError(error, "Não foi possível carregar agora. Tente de novo em instantes.") };
  return { data: data as SellerOutreachState, error: null };
}

export async function loadSellerMe(token: string): Promise<SellerMe | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seller_outreach_me", { p_token: token, p_ip_hash: await outreachIpHash() });
  return error ? null : (data as SellerMe);
}

export async function loadOutreachOverview(from: string): Promise<{ data: OutreachSummary | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outreach_report", { p_from: from });
  if (error) return { data: null, error: outreachError(error, "Não foi possível carregar os clientes das vendedoras.") };
  return { data: data as OutreachSummary, error: null };
}

/** Mensagem enviada: nome do cliente, hora e texto. Sem telefone; o banco apaga depois de 30 dias. */
export type OutreachMessage = { id: string; seller_id: string; seller: string; customer: string; message: string; at: string; status: OutreachStatus; status_at: string | null };

/** Só para a gestão: o banco confere se é o dono (login do painel) ou a gerente (sessão dela). */
export async function loadOutreachMessages(from: string): Promise<{ data: OutreachMessage[] | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("outreach_messages_list", { p_token: (await managerToken()) ?? null, p_from: from });
  if (error) return { data: null, error: outreachError(error, "Não foi possível carregar as mensagens.") };
  return { data: (data ?? []) as OutreachMessage[], error: null };
}

export async function loadManagerOutreach(from: string): Promise<{ data: OutreachSummary | null; error: string | null }> {
  const token = await managerToken();
  if (!token) return { data: null, error: "Entre novamente." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manager_outreach_report", { p_token: token, p_from: from });
  if (error || !data) return { data: null, error: "Não foi possível carregar os clientes das vendedoras." };
  return { data: data as OutreachSummary, error: null };
}
