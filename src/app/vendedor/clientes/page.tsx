import { PortalDenied } from "@/components/portal-view";
import { SellerCustomers } from "@/components/seller-customers";
import { loadSellerOutreachState } from "@/server/outreach";
import { sellerSession } from "@/server/seller-session";

export default async function SellerCustomersPage() {
  const session = await sellerSession();
  if (session.error) return <PortalDenied message={session.error} />;
  const { data, error } = await loadSellerOutreachState(session.token);
  if (!data) return <PortalDenied message={error ?? "Não foi possível carregar a área de clientes."} />;
  return <SellerCustomers sellerName={session.name} initial={data} />;
}
