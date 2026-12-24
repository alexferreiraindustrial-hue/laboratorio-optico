import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OutreachOverview } from "@/components/outreach-overview";
import { Brand, PortalDenied } from "@/components/portal-view";
import { outreachTab } from "@/lib/domain/outreach-board";
import { loadManagerOutreach, loadOutreachMessages, outreachPeriodStart } from "@/server/outreach";

export default async function ManagerCustomersPage({ searchParams }: { searchParams: Promise<{ aba?: string; periodo?: string; v?: string }> }) {
  const params = await searchParams;
  const tab = outreachTab(params.aba);
  // A aba Semana mostra sempre a semana atual.
  const period = outreachPeriodStart(tab === "semana" ? undefined : params.periodo);
  const [{ data, error }, messages] = await Promise.all([loadManagerOutreach(period.from), tab === "detalhes" ? null : loadOutreachMessages(period.from)]);
  if (!data) return <PortalDenied message={error ?? "Acesso indisponível."} loginHref="/gerente/login" />;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle="Gerente · clientes das vendedoras" />
        <Link href="/gerente" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]"><ArrowLeft size={16} /> Serviços</Link>
      </header>
      <h1 className="text-2xl font-semibold tracking-tight">Acompanhamento das vendedoras</h1>
      <Link href="/gerente/aniversariantes" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">Aniversariantes</Link>
      <OutreachOverview data={data} period={period.key} basePath="/gerente/clientes" tab={tab} seller={params.v ?? ""} messages={messages} />
    </div>
  );
}
