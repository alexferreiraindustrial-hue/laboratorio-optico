import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ token: "manager-token" as string, role: "admin", result: { data: null as unknown, error: null as { message: string } | null }, set: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Map(), cookies: async () => ({ get: () => (state.token ? { value: state.token } : undefined), set: state.set }) }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: state.rpc }) }));
vi.mock("./session", () => ({ requireProfile: async () => ({ role: state.role, supabase: { rpc: state.rpc } }) }));

import { MANAGER_COOKIE, loadManagerOverview } from "./manager";
import { managerSignIn, saveManagerAccess } from "./manager-actions";

const form = (values: Record<string, string>) => { const data = new FormData(); for (const [key, value] of Object.entries(values)) data.set(key, value); return data; };

beforeEach(() => { state.token = "manager-token"; state.role = "admin"; state.result = { data: null, error: null }; state.set.mockReset(); state.rpc.mockReset().mockImplementation(async () => state.result); });

it("exige sessão válida, mas não derruba a gerente quando a conexão falha", async () => {
  await expect(loadManagerOverview()).rejects.toThrow("redirect:/gerente/login");
  state.result.error = { message: "network" };
  expect((await loadManagerOverview()).error).toContain("Tente novamente");
  state.token = "";
  await expect(loadManagerOverview()).rejects.toThrow("redirect:/gerente/login");
});

it("guarda o token só no cookie HttpOnly da área da gerente", async () => {
  state.result.data = { ok: false };
  expect(await managerSignIn(form({ login: "g", password: "p" }))).toEqual({ ok: false, message: "Login ou senha inválidos." });
  expect(state.set).not.toHaveBeenCalled();
  state.result.data = { ok: true, token: "private" };
  expect(await managerSignIn(form({ login: "g", password: "p" }))).toEqual({ ok: true, to: "/gerente" });
  expect(state.set).toHaveBeenCalledWith(MANAGER_COOKIE, "private", expect.objectContaining({ httpOnly: true, path: "/gerente" }));
});

it("leva a vendedora que entrou pela tela da gerente para a área dela", async () => {
  state.rpc.mockImplementation(async (name: string) => name === "seller_app_login" ? { data: { token: "seller-private", name: "Ana" }, error: null } : { data: { ok: false }, error: null });
  expect(await managerSignIn(form({ login: "ana", password: "p" }))).toEqual({ ok: true, to: "/vendedor" });
  expect(state.set).toHaveBeenCalledTimes(1);
  expect(state.set).toHaveBeenCalledWith("oticahub-seller-access", "seller-private", expect.objectContaining({ httpOnly: true, path: "/vendedor" }));
  state.set.mockReset();
  state.rpc.mockReset().mockResolvedValue({ data: null, error: { message: "Muitas tentativas" } });
  expect((await managerSignIn(form({ login: "ana", password: "p" }))).ok).toBe(false);
  expect(state.rpc).toHaveBeenCalledTimes(1);
});

it("só administrador ou gestor cadastra, com login e senha válidos", async () => {
  const valid = { name: "Gerente", login: "gerente", password: "senha-ficticia-1" };
  state.role = "montador";
  expect((await saveManagerAccess(form(valid))).ok).toBe(false);
  state.role = "admin";
  expect((await saveManagerAccess(form({ ...valid, login: "com espaço" }))).ok).toBe(false);
  expect((await saveManagerAccess(form({ ...valid, password: "curta" }))).ok).toBe(false);
  expect(state.rpc).not.toHaveBeenCalled();
  expect((await saveManagerAccess(form(valid))).ok).toBe(true);
});

it("marketing entra direto no acompanhamento e é cadastrado pela regra própria", async () => {
  state.rpc.mockImplementation(async (name: string) => ({ data: name === "manager_role" ? { name: "Júlia", marketing: true } : { ok: true, token: "private" }, error: null }));
  expect(await managerSignIn(form({ login: "m", password: "p" }))).toEqual({ ok: true, to: "/gerente/clientes" });
  state.rpc.mockClear();
  await saveManagerAccess(form({ kind: "marketing", name: "Júlia", login: "marketing", password: "senha-ficticia-1" }));
  expect(state.rpc).toHaveBeenCalledWith("save_marketing_access", expect.anything());
});
