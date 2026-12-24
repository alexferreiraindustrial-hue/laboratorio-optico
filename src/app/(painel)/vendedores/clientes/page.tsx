import Link from "next/link";
import { OutreachOverview } from "@/components/outreach-overview";
import { OutreachSettingsForm } from "@/components/outreach-settings-form";
import { PageHeading } from "@/components/shell";
import { EmptyState } from "@/components/ui";
import { can } from "@/lib/domain/permissions";
import { outreachTab } from "@/lib/domain/outreach-board";
import { loadOutreachMessages, loadOutreachOverview, outreachPeriodStart } from "@/server/outreach";
import { requireProfile } from "@/server/session";

export default async function SellerCustomersOverviewPage({ searchParams }: { searchParams: Promise<{ aba?: string; periodo?: string; v?: string }> }) {
  const { role } = await requireProfile();
  if (!can(role, "portal.manage")) return <EmptyState title="Sem acesso" text="Apenas gestor ou administrador vê os clientes das vendedoras." />;
  const params = await searchParams;
  const tab = outreachTab(params.aba);
  // A aba Semana mostra sempre a semana atual.
  const period = outreachPeriodStart(tab === "semana" ? undefined : params.periodo);
  const [{ data, error }, messages] = await Promise.all([loadOutreachOverview(period.from), tab === "detalhes" ? null : loadOutreachMessages(period.from)]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Acompanhamento das vendedoras" description="Meta da semana, mensagens enviadas e resultado de cada uma." />
      {role==="admin" && <Link href="/vendedores/aniversariantes" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">Aniversariantes</Link>}
      {data ? <OutreachOverview data={data} period={period.key} basePath="/vendedores/clientes" tab={tab} seller={params.v ?? ""} messages={messages} settingsForm={<OutreachSettingsForm settings={data.settings} />} /> : <EmptyState title="Não carregou" text={error ?? "Tente de novo em instantes."} />}
    </div>
  );
}
