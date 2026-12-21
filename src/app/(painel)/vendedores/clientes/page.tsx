import { OutreachOverview } from "@/components/outreach-overview";
import { OutreachSettingsForm } from "@/components/outreach-settings-form";
import { PageHeading } from "@/components/shell";
import { EmptyState } from "@/components/ui";
import { can } from "@/lib/domain/permissions";
import { loadOutreachOverview, outreachPeriodStart } from "@/server/outreach";
import { requireProfile } from "@/server/session";

export default async function SellerCustomersOverviewPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { role } = await requireProfile();
  if (!can(role, "portal.manage")) return <EmptyState title="Sem acesso" text="Apenas gestor ou administrador vê os clientes das vendedoras." />;
  const period = outreachPeriodStart((await searchParams).periodo);
  const { data, error } = await loadOutreachOverview(period.from);
  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Acompanhamento das vendedoras" description="Planilhas de compradores, quem já foi avisado pelo WhatsApp e quem voltou a comprar." />
      {data ? <OutreachSettingsForm settings={data.settings} /> : null}
      {data ? <OutreachOverview data={data} period={period.key} basePath="/vendedores/clientes" /> : <EmptyState title="Não carregou" text={error ?? "Tente de novo em instantes."} />}
    </div>
  );
}
