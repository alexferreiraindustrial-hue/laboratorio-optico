import { LensForecastEditor } from "@/components/lens-forecast-editor";
import { OrderDrawer } from "@/components/order-drawer";
import { OrderForm } from "@/components/order-form";
import { OrderWorkspace } from "@/components/order-workspace";
import { loadOrderDetail } from "@/server/order-detail";
import { loadCatalogs } from "@/server/queries";
import { waitingForFrame } from "@/lib/domain/operations";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { PackageOpen, RefreshCw } from "lucide-react";
import Link from "next/link";
import { LensBoard, type LensLane } from "@/components/lens-board";
import { Button } from "@/components/ui";
import { can } from "@/lib/domain/permissions";
import { loadLensQueue, loadSupplierStats } from "@/server/flow";
import { requireProfile } from "@/server/session";

export default async function LentesPage({ searchParams }: { searchParams: Promise<{os?:string;ver?:string}> }) {
  const raw = await searchParams;
  const { role } = await requireProfile();
  const [{ rows, error }, stats] = await Promise.all([loadLensQueue(), loadSupplierStats()]);
  const detail = raw.os && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw.os) ? await loadOrderDetail(raw.os) : null;
  const catalogs = await loadCatalogs();
  const now = new Date();
  const lane: LensLane = raw.ver === "percurso" || raw.ver === "armacao" ? raw.ver : "laboratorio";
  const closeHref = lane === "laboratorio" ? "/lentes" : `/lentes?ver=${lane}`;

  return (
    <>
    <div className="lab-reference-lenses flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-[26px] font-bold leading-tight tracking-tight md:text-[30px]">Lentes</h1><p className="text-sm text-[var(--muted)]">{rows.filter((row) => !waitingForFrame(row)).length} OS esperando lente. As mais urgentes aparecem primeiro.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {["admin","gestor","montador"].includes(role) && <Button variant="secondary" asChild><Link href="/lentes/romaneios">Romaneios Grow</Link></Button>}
          <Button variant="secondary" className="rounded-full md:h-11 md:px-4" asChild><Link href="/laboratorio/auditoria-local">Auditar gaveta</Link></Button>
          <Button variant="secondary" className="rounded-full md:h-11 md:px-4" asChild><Link href="/lentes/fornecedores"><RefreshCw size={16}/>Consultar laboratórios</Link></Button>
          {can(role, "orders.status") ? <Button className="rounded-full md:h-11 md:px-4" asChild><Link href="/laboratorio/rapido?modo=lentes"><PackageOpen size={16}/>Bipar chegada</Link></Button> : null}
        </div>
      </header>
      {error ? (
        <p className="rounded-lg border border-[var(--edge-f3c9c4)] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">Não foi possível carregar as previsões. Verifique se a migração do fluxo de produção foi aplicada.</p>
      ) : null}
      <LensBoard key={lane} lane={lane} sellers={catalogs.sellers} rows={rows} canEdit={can(role, "orders.write")} canRelease={can(role, "orders.status") && role !== "montador"} nowIso={now.toISOString()} />
      {stats.avgLeadDays != null ? <p className="text-xs text-[var(--muted)]">Últimos 60 dias: a lente leva em média {stats.avgLeadDays.toFixed(1).replace(".", ",")} dias para chegar{stats.onTime == null ? "" : ` · ${Math.round(stats.onTime * 100)}% chegaram na data prevista`}.</p> : null}
    </div>
    {detail ? <OrderDrawer key={detail.order.id} client={detail.order.client_name} title={`OS ${visibleOrderNumber(detail.order)}`} closeHref={closeHref} detailHref={`/laboratorio/${detail.order.id}`}
      editor={catalogs ? <><OrderForm laboratories={catalogs.laboratories} sellers={catalogs.sellers} stores={catalogs.stores} sellerLinks={catalogs.sellerLinks} order={detail.order}/><LensForecastEditor orderId={detail.order.id} expectedAt={detail.order.lens_expected_at} supplierRef={detail.order.lens_supplier_ref}/></> : undefined}
      workspace={<OrderWorkspace {...detail} mode="laboratorio"/>}/> : null}
    </>
  );
}
