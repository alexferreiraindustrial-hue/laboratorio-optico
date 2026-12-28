"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { can } from "@/lib/domain/permissions";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";
import { MANAGER_COOKIE, loadManagerRole, loginManager, managerCookieOptions, managerToken } from "./manager";
import { loginSellerApp } from "./portal";
import { SELLER_COOKIE, sellerCookieOptions } from "./seller-session";
import { requireProfile } from "./session";

export async function managerSignIn(formData: FormData) {
  const result = await loginManager(String(formData.get("login") ?? ""), String(formData.get("password") ?? ""));
  if (result.ok) {
    (await cookies()).set(MANAGER_COOKIE, result.token, managerCookieOptions());
    const role = await loadManagerRole(result.token);
    return { ok: true as const, to: role?.marketing ? "/gerente/clientes" as const : "/gerente" as const };
  }
  if (!result.invalid) return { ok: false as const, message: result.message };
  // Vendedora que abriu a tela da gerente: entra na área dela, com a mesma conferência de senha.
  const seller = await loginSellerApp(String(formData.get("login") ?? ""), String(formData.get("password") ?? ""));
  if (!seller.ok) return { ok: false as const, message: seller.message.startsWith("Muitas") ? seller.message : result.message };
  (await cookies()).set(SELLER_COOKIE, seller.token, sellerCookieOptions());
  return { ok: true as const, to: "/vendedor" as const };
}

export async function managerSignOut() {
  const token = await managerToken();
  if (token) await (await createClient()).rpc("manager_logout", { p_token: token });
  (await cookies()).set(MANAGER_COOKIE, "", { ...managerCookieOptions(), maxAge: 0 });
  redirect("/gerente/login");
}

export async function saveManagerAccess(formData: FormData): Promise<ActionResult> {
  const { supabase, role } = await requireProfile();
  const marketing = formData.get("kind") === "marketing";
  if (!can(role, "portal.manage")) return { ok: false, message: "Sem permissão para criar este acesso." };
  const name = String(formData.get("name") ?? "").trim();
  const login = String(formData.get("login") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (name.length < 2) return { ok: false, message: "Informe o nome de quem vai usar." };
  if (!/^[a-z0-9._-]{3,40}$/.test(login)) return { ok: false, message: "O login deve ter de 3 a 40 letras ou números, sem espaço nem acento." };
  if (password.length < 8 || new TextEncoder().encode(password).length > 64) return { ok: false, message: "Use uma senha de 8 a 64 caracteres." };
  const { error } = await supabase.rpc(marketing ? "save_marketing_access" : "save_manager_access", { p_name: name, p_login: login, p_password: password });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/vendedores");
  return { ok: true, message: `Acesso salvo. Login: ${login}. Entrada em lab.oticahub.com/gerente/login` };
}

export async function setManagerAccessActive(id: string, active: boolean): Promise<ActionResult> {
  const { supabase, role } = await requireProfile();
  if (!can(role, "portal.manage")) return { ok: false, message: "Sem permissão para alterar o acesso da gerente." };
  const { error } = await supabase.rpc("set_manager_access_active", { p_id: id, p_active: active });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/vendedores");
  return { ok: true, message: active ? "Acesso reativado." : "Acesso desativado e sessões encerradas." };
}
