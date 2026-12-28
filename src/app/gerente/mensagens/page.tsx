import { redirect } from "next/navigation";
import { PortalDenied } from "@/components/portal-view";
import { SellerCustomers } from "@/components/seller-customers";
import { senderName } from "@/lib/domain/outreach";
import { loadManagerRole, managerToken } from "@/server/manager";
import { loadSellerOutreachState } from "@/server/outreach";

/** Pós-venda do marketing: a mesma tela das vendedoras, com a planilha só no navegador. A gerente não envia. */
export default async function MarketingMessagesPage() {
  const token = await managerToken();
  if (!token) redirect("/gerente/login");
  const role = await loadManagerRole();
  if (!role?.marketing) redirect("/gerente/clientes");
  const { data, error } = await loadSellerOutreachState(token);
  if (!data) return <PortalDenied message={error ?? "Não foi possível carregar agora."} loginHref="/gerente/login" />;
  return <SellerCustomers sellerName={senderName(role.name)} initial={data} initialMe={null} marketing />;
}
