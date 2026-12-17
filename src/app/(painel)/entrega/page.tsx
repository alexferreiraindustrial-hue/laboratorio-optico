import Link from "next/link";
import { QuickLaunch } from "@/components/quick-launch";
import { PageHeading } from "@/components/shell";
import { loadCatalogs } from "@/server/queries";
import { requireProfile } from "@/server/session";

export default async function EntregaPage() {
  const [{ role }, catalogs] = await Promise.all([requireProfile(), loadCatalogs()]);
  return (
    <div className="flex flex-col gap-1">
      <PageHeading
        title="Saída e entrega"
        description="Bipe as OS prontas que estão saindo do laboratório."
      />
      {["admin","gestor"].includes(role)&&<Link href="/pos-venda" className="min-h-11 py-2 text-sm font-semibold text-[var(--link)] underline">Pós-venda: confirmar entrega ao cliente</Link>}
      <QuickLaunch
        role={role}
        laboratories={catalogs.laboratories}
        sellers={catalogs.sellers}
        stores={catalogs.stores}
        sellerLinks={catalogs.sellerLinks}
        initialMode="saida"
      />
    </div>
  );
}
