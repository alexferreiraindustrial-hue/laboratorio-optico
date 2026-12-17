import { PortalDenied, PortalOrder } from "@/components/portal-view";
import { managerFilters, managerQuery } from "@/lib/domain/manager";
import { loadManagerDetail } from "@/server/manager";

type Props = { params: Promise<{ orderId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ManagerOrderPage({ params, searchParams }: Props) {
  const { orderId } = await params;
  const back = `/gerente${managerQuery(managerFilters(await searchParams))}`;
  const { detail, error } = await loadManagerDetail(orderId);
  if (!detail) return <PortalDenied message={error ?? "OS não encontrada."} loginHref="/gerente/login" />;
  return <PortalOrder kind="loja" token="" detail={detail} error={error} basePath={back} backLabel="Voltar" readOnly />;
}
