import "server-only";
import { createHash } from "crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ManagerSeller } from "@/lib/domain/manager";
import { createClient } from "@/lib/supabase/server";
import type { PortalDetail, PortalOrder } from "./portal";

export const MANAGER_COOKIE = "oticahub-manager-access";

export const managerCookieOptions = () => ({
  path: "/gerente", httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, maxAge: 60 * 60 * 24 * 7,
});

export type ManagerOrder = PortalOrder & { seller_id: string | null; delivered_at: string | null; service_description?: string | null };
export type ManagerOverview = { name: string; sellers: ManagerSeller[]; orders: ManagerOrder[] };

async function ipHash() {
  const list = await headers();
  const ip = list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export async function managerToken() {
  return (await cookies()).get(MANAGER_COOKIE)?.value ?? null;
}

export type ManagerRole = { name: string; marketing: boolean };

/** Quem está nesta sessão: a gerente (só consulta) ou o marketing (consulta e manda mensagem). */
export async function loadManagerRole(token?: string): Promise<ManagerRole | null> {
  const current = token ?? await managerToken();
  if (!current) return null;
  const { data, error } = await (await createClient()).rpc("manager_role", { p_token: current });
  return error || !data ? null : (data as ManagerRole);
}

export async function loginManager(login: string, password: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manager_login", { p_login: login, p_password: password, p_ip_hash: await ipHash() });
  if (error) return { ok: false as const, message: error.message.includes("Muitas tentativas") ? "Muitas tentativas. Aguarde alguns minutos." : "Não foi possível entrar agora. Tente novamente.", invalid: false };
  const row = data as { ok?: boolean; token?: string } | null;
  if (!row?.ok || !row.token) return { ok: false as const, message: "Login ou senha inválidos.", invalid: true };
  return { ok: true as const, token: row.token };
}

/** Sessão vencida ou desativada volta para o login; falha de conexão mostra o erro sem derrubar a sessão. */
export async function loadManagerOverview(): Promise<{ data: ManagerOverview | null; error: string | null }> {
  const token = await managerToken();
  if (!token) redirect("/gerente/login");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manager_overview", { p_token: token });
  if (error) return { data: null, error: "Não foi possível carregar os serviços agora. Tente novamente em instantes." };
  if (!data) redirect("/gerente/login");
  return { data: data as ManagerOverview, error: null };
}

export async function loadManagerDetail(orderId: string): Promise<{ detail: PortalDetail | null; error: string | null }> {
  const token = await managerToken();
  if (!token) redirect("/gerente/login");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manager_order_detail", { p_token: token, p_order_id: orderId });
  if (error) return { detail: null, error: "Não foi possível carregar esta OS." };
  return { detail: (data ?? null) as PortalDetail | null, error: data ? null : "OS não encontrada ou acesso encerrado." };
}

/** Pedidos antigos (Grown e Zeiss) para a busca da gerente. Sem sessão válida, nada. */
export async function loadManagerHistory(query: string) {
  const token = await managerToken();
  if (!token || query.trim().length < 3) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("manager_search_history", { p_token: token, p_query: query });
  if (error || !Array.isArray(data)) return [];
  return data as { provider: "essilor-grown" | "zeiss"; supplier_id: string; os_number: string | null; ordered_on: string; client_name: string | null; lenses: string }[];
}
