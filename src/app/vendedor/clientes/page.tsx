import Link from "next/link";
import { PortalDenied } from "@/components/portal-view";
import { SellerCustomers } from "@/components/seller-customers";
import { loadSellerMe, loadSellerOutreachState } from "@/server/outreach";
import { sellerSession } from "@/server/seller-session";

export default async function SellerCustomersPage() {
  const session = await sellerSession();
  if (session.error) return <PortalDenied message={session.error} />;
  const [{ data, error }, me] = await Promise.all([loadSellerOutreachState(session.token), loadSellerMe(session.token)]);
  if (!data) return <PortalDenied message={error ?? "Não foi possível carregar a área de clientes."} />;
  return <><div className="mx-auto max-w-5xl px-4 pt-4"><Link href="/vendedor/aniversariantes" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">Aniversariantes</Link></div><SellerCustomers sellerName={session.name} initial={data} initialMe={me} /></>;
}
