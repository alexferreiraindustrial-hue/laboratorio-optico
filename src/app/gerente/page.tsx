import { ManagerHome } from "@/components/manager-view";
import { PortalDenied } from "@/components/portal-view";
import { managerFilters } from "@/lib/domain/manager";
import { loadManagerOverview } from "@/server/manager";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ManagerPage({ searchParams }: Props) {
  const filters = managerFilters(await searchParams);
  const { data, error } = await loadManagerOverview();
  if (!data) return <PortalDenied message={error ?? "Acesso indisponível."} loginHref="/gerente/login" />;
  return <ManagerHome data={data} filters={filters} />;
}
