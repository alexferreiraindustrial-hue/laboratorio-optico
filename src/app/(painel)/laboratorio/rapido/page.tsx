import {ReadyEntry} from "@/components/ready-entry";
import {can} from "@/lib/domain/permissions";
import { QuickLaunch } from "@/components/quick-launch";
import { IconLink } from "@/components/icon-action";
import { Tags } from "lucide-react";
import { loadCatalogs } from "@/server/queries";
import { requireProfile } from "@/server/session";

export default async function LancamentoRapidoPage({ searchParams }: { searchParams: Promise<{ modo?: string }> }) {
  const { modo } = await searchParams;
  const [{ role }, catalogs] = await Promise.all([requireProfile(), loadCatalogs()]);
  const initialMode = modo === "saida" || modo === "lentes" ? modo : "entrada";
  return (
    <div className="flex flex-col gap-1">
      <h1 className="sr-only">Lançar OS</h1>
        <div className="lg-actions mb-2">
          <IconLink href="/laboratorio/etiquetas?periodo=hoje" icon={Tags}>Etiquetas de hoje</IconLink>
          <IconLink href="/laboratorio/nova" image="receita">Cadastro completo</IconLink>
          {can(role, "orders.write") && (
            <IconLink href="/assistencia?nova=1" image="montagem">Lançar assistência</IconLink>
          )}
        </div>
      {can(role,"orders.write")&&<ReadyEntry sellers={catalogs.sellers}/>}
      <QuickLaunch
        role={role}
        laboratories={catalogs.laboratories}
        sellers={catalogs.sellers}
        stores={catalogs.stores}
        sellerLinks={catalogs.sellerLinks}
        initialMode={initialMode}
      />
    </div>
  );
}
