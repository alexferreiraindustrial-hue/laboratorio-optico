import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loadPortalIdentity } from "./portal";

export const SELLER_COOKIE = "oticahub-seller-access";
export const SELLER_ENDED = "Seu acesso neste aparelho foi encerrado. Isso acontece quando você entra em mais de 3 aparelhos. Entre de novo com seu código e senha.";

export const sellerCookieOptions = () => ({
  path: "/vendedor", httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, maxAge: 60 * 60 * 24 * 7,
});

export async function sellerSession() {
  const token = (await cookies()).get(SELLER_COOKIE)?.value;
  if (!token) redirect("/vendedor/login");
  const identity = await loadPortalIdentity(token);
  // Acesso encerrado (entrou em mais de 3 aparelhos ou foi desligado): pede para entrar de novo.
  const ended = identity.error && /revogado|inválido/.test(identity.error) ? SELLER_ENDED : identity.error;
  return { token, name: identity.name, error: ended || (identity.kind !== "seller" ? "Este acesso não é de um vendedor." : null) };
}
