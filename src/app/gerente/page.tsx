import { ManagerHome } from "@/components/manager-view";
import { PortalDenied } from "@/components/portal-view";
import { managerFilters } from "@/lib/domain/manager";
import { loadManagerHistory, loadManagerOverview, loadManagerRole } from "@/server/manager";
import { HistoryHintList } from "@/components/history-hint";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ManagerPage({ searchParams }: Props) {
  const filters = managerFilters(await searchParams);
  const [{ data, error }, role] = await Promise.all([loadManagerOverview(), loadManagerRole()]);
  if (!data) return <PortalDenied message={error ?? "Acesso indisponível."} loginHref="/gerente/login" />;
  const q = filters.q?.trim() ?? "";
  const history = q ? await loadManagerHistory(q) : [];
  return <ManagerHome marketing={role?.marketing} data={data} filters={filters} history={history.length ? <HistoryHintList rows={history} q={q} linked={false} /> : null} />;
}
