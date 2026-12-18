import { ClientContact } from "@/components/client-contact";
import { OffBanner } from "@/components/off-banner";
import { LensForecastEditor } from "@/components/lens-forecast-editor";
import { OrderDrawer } from "@/components/order-drawer";
import { OrderForm } from "@/components/order-form";
import { OrderWorkspace } from "@/components/order-workspace";
import { loadOrderDetail } from "@/server/order-detail";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { can } from "@/lib/domain/permissions";
import { OrderScreen } from "@/components/order-screen";
import { STATUS_LABEL, type OrderStatus } from "@/lib/domain/constants";
import { loadCatalogs, loadOrders, loadOrderTabCounts, type OrderFilters } from "@/server/queries";
import { requireProfile } from "@/server/session";
import { searchHistory } from "@/server/supplier-history";
import { dayLabel, parseSearch, PROVIDER_LABEL } from "@/lib/domain/supplier-history";
import Link from "next/link";

export default async function LaboratorioPage({
  searchParams,
}: {
  searchParams: Promise<OrderFilters>;
}) {
  const raw = await searchParams;
  const filters: OrderFilters = !raw.tab && !raw.status && !raw.q ? { ...raw, tab: "andamento" } : raw;
  const [{ orders, count, page, pageSize, error }, catalogs, session, tabCounts] = await Promise.all([
    loadOrders(filters),
    loadCatalogs(),
    requireProfile(),
    loadOrderTabCounts(),
  ]);

  const history = raw.q && parseSearch(raw.q) ? (await searchHistory(raw.q)).rows : [];
  const detail = raw.os && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw.os) ? await loadOrderDetail(raw.os) : null;
  const closeParams = new URLSearchParams(Object.entries(raw).filter(([key, value]) => key !== "os" && Boolean(value)) as [string, string][]);
  const closeHref = `/laboratorio${closeParams.size ? `?${closeParams}` : ""}`;
  return (
    <>
    {history.length > 0 && (
      <section aria-label="Pedidos antigos" className="no-print mb-3 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">Pedidos antigos (Grown e Zeiss) · {history.length === 40 ? "40 ou mais" : history.length} encontrado{history.length > 1 ? "s" : ""}</p>
          <Link href={`/assistencia/historico?q=${encodeURIComponent(raw.q ?? "")}`} className="text-sm font-semibold text-[var(--link)] hover:underline">Ver no histórico e abrir garantia →</Link>
        </div>
        <ul className="mt-2 grid gap-1 text-sm">
          {history.slice(0, 5).map((row) => (
            <li key={row.id}>
              <Link href={`/assistencia/historico?q=${encodeURIComponent(row.os_number ?? row.supplier_id)}`} className="hover:underline">
                <span className="font-semibold">{row.os_number ? `OS ${row.os_number}` : `Pedido ${row.supplier_id}`}</span>
                {row.client_name ? ` · ${row.client_name}` : ""}
                <span className="text-[var(--muted)]"> · {dayLabel(row.ordered_on)} · {PROVIDER_LABEL[row.provider]}{row.lenses ? ` · ${row.lenses.slice(0, 60)}` : ""}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    )}
    <OrderScreen
      title={filters.status && STATUS_LABEL[filters.status as OrderStatus] ? STATUS_LABEL[filters.status as OrderStatus] : "Fila de produção"}
      description={filters.status ? `Somente OS em ${STATUS_LABEL[filters.status as OrderStatus] ?? filters.status}.` : ""}
      basePath="/laboratorio"
      detailPath="/laboratorio"
      orders={orders}
      count={count}
      page={page}
      pageSize={pageSize}
      filters={filters}
      laboratories={catalogs.laboratories}
      sellers={catalogs.sellers}
      role={session.role}
      error={error ?? catalogs.errors[0] ?? null}
      tabCounts={tabCounts}
      wipLimits={((catalogs.settings.lean ?? {}) as { wip?: Record<string, number> }).wip}
    />
    {detail ? <OrderDrawer key={detail.order.id} client={detail.order.client_name} title={`OS ${visibleOrderNumber(detail.order)}`} closeHref={closeHref} detailHref={`/laboratorio/${detail.order.id}`}
      editor={can(session.role, "orders.write") ? <>{detail.order.audit_off_at&&<OffBanner id={detail.order.id} offAt={detail.order.audit_off_at} editable/>}{detail.clientContact&&<ClientContact compact clientName={detail.order.client_name} id={detail.order.id} status={detail.order.status} contact={detail.clientContact} editable/>}<OrderForm laboratories={catalogs.laboratories} sellers={catalogs.sellers} stores={catalogs.stores} sellerLinks={catalogs.sellerLinks} order={detail.order} /><LensForecastEditor orderId={detail.order.id} expectedAt={detail.order.lens_expected_at} supplierRef={detail.order.lens_supplier_ref} /></> : undefined}
      workspace={<OrderWorkspace {...detail} mode="laboratorio" />}
    /> : null}
    </>
  );
}
