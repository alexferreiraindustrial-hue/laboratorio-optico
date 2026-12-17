import {ReadyEntry} from "@/components/ready-entry";
import {can} from "@/lib/domain/permissions";
import { QuickLaunch } from "@/components/quick-launch";
import { Button } from "@/components/ui";
import Link from "next/link";
import { loadCatalogs } from "@/server/queries";
import { requireProfile } from "@/server/session";

export default async function LancamentoRapidoPage({ searchParams }: { searchParams: Promise<{ modo?: string }> }) {
  const { modo } = await searchParams;
  const [{ role }, catalogs] = await Promise.all([requireProfile(), loadCatalogs()]);
  const initialMode = modo === "saida" || modo === "lentes" ? modo : "entrada";
  const entry = initialMode === "entrada";
  const title = entry ? "Lançar serviço" : initialMode === "lentes" ? "Bipar lentes que chegaram" : "Saída e entrega";
  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>{title}</h1>
        {entry ? <Button variant="secondary" asChild><Link href="/laboratorio/nova">Cadastro completo</Link></Button> : null}
      </header>
      <QuickLaunch
        key={initialMode}
        role={role}
        laboratories={catalogs.laboratories}
        sellers={catalogs.sellers}
        stores={catalogs.stores}
        sellerLinks={catalogs.sellerLinks}
        initialMode={initialMode}
      />
      {entry && can(role, "orders.write") ? <ReadyEntry sellers={catalogs.sellers} /> : null}
    </div>
  );
}
