import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OutreachOverview } from "@/components/outreach-overview";
import { Brand, PortalDenied } from "@/components/portal-view";
import { loadManagerOutreach } from "@/server/outreach";

export default async function ManagerCustomersPage() {
  const { data, error } = await loadManagerOutreach();
  if (!data) return <PortalDenied message={error ?? "Acesso indisponível."} loginHref="/gerente/login" />;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle="Gerente · clientes das vendedoras" />
        <Link href="/gerente" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]"><ArrowLeft size={16} /> Serviços</Link>
      </header>
      <h1 className="text-2xl font-semibold tracking-tight">Clientes das vendedoras</h1>
      <OutreachOverview data={data} />
    </div>
  );
}
