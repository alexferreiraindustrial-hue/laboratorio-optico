import Link from "next/link";
import { GrowWarrantyDocuments } from "@/components/grow-warranty-documents";
import { HistoryImport } from "@/components/history-import";
import { STATUS_LABEL, type OrderStatus } from "@/lib/domain/constants";
import { can } from "@/lib/domain/permissions";
import { dayLabel, parseSearch, prescriptionLine, PROVIDER_LABEL } from "@/lib/domain/supplier-history";
import { requireProfile } from "@/server/session";
import { searchHistory } from "@/server/supplier-history";

const box = "rounded-[20px] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)]";

export default async function HistoricoPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { role } = await requireProfile();
  const q = String((await searchParams).q ?? "").slice(0, 80);
  const query = parseSearch(q);
  const result = query ? await searchHistory(q) : { rows: [] };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Histórico de pedidos</h1>
        <Link href="/assistencia" className="text-sm font-semibold text-[var(--link)] hover:underline">Voltar para Assistência</Link>
      </div>
      <form className={`${box} flex flex-wrap items-end gap-2`} action="/assistencia/historico">
        <label className="min-w-[240px] flex-1 text-sm font-medium">OS, pedido, nota ou cliente
          <input name="q" defaultValue={q} autoFocus autoComplete="off" maxLength={80} placeholder="Ex.: 478943 ou Maria"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-base outline-none focus:border-[var(--focus)] sm:text-sm" />
        </label>
        <button className="min-h-11 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-white">Buscar</button>
        <p className="w-full text-xs text-[var(--muted)]">Pedidos antigos da Grown e da Zeiss, só para consulta e garantia. Não entram em painel, meta nem contagem. Sem valores.</p>
      </form>

      {"missing" in result && result.missing ? <p className={`${box} text-sm text-[var(--muted)]`}>O histórico ainda não foi instalado no banco.</p>
        : "error" in result && result.error ? <p role="alert" className={`${box} text-sm text-[var(--danger)]`}>{result.error}</p>
        : q && !query ? <p className={`${box} text-sm text-[var(--muted)]`}>Digite pelo menos 3 letras ou números.</p>
        : query && !result.rows.length ? <p className={`${box} text-sm text-[var(--muted)]`}>Nada encontrado para “{q}”.</p>
        : null}

      {result.rows.length > 0 && (
        <ul className="grid gap-3">
          {result.rows.map((row) => {
            const od = prescriptionLine(row.data.receita?.OD), oe = prescriptionLine(row.data.receita?.OE);
            const warranty = new URLSearchParams({ nova: "1", original: row.os_number ?? row.supplier_id, ...(row.client_name ? { cliente: row.client_name } : {}) });
            return (
              <li key={row.id} className={box}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold">{row.os_number ? `OS ${row.os_number}` : "Sem OS"}{row.client_name ? ` · ${row.client_name}` : ""}</p>
                    <p className="text-xs text-[var(--muted)]">
                      Pedido em {dayLabel(row.ordered_on)} · {PROVIDER_LABEL[row.provider]} {row.provider === "zeiss" ? "ID" : "pedido"} {row.supplier_id}
                      {row.invoice_number ? ` · Nota ${row.invoice_number}` : ""}{row.data.faturamento ? ` · Faturado ${row.data.faturamento}` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--link)]">Entregue · histórico</span>
                </div>
                {row.data.produtos?.length ? (
                  <ul className="mt-3 text-sm">{row.data.produtos.map((p, i) => <li key={i}>{p.description}{p.quantity ? <span className="text-[var(--muted)]"> · {p.quantity.replace(/,00$/, "")}</span> : null}</li>)}</ul>
                ) : row.lenses ? <p className="mt-3 text-sm">{row.lenses}</p> : null}
                {(od || oe || row.doctor) && (
                  <dl className="mt-2 grid gap-x-4 gap-y-0.5 text-xs text-[var(--muted)] sm:grid-cols-[auto_1fr]">
                    {od && <><dt className="font-semibold">OD</dt><dd>{od}</dd></>}
                    {oe && <><dt className="font-semibold">OE</dt><dd>{oe}</dd></>}
                    {row.doctor && <><dt className="font-semibold">Médico</dt><dd>{row.doctor}</dd></>}
                  </dl>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  {can(role, "orders.write") && (row.provider === "essilor-grown"
                    ? <GrowWarrantyDocuments supplierId={row.supplier_id} localInvoiceNumber={process.env.LABGOLD_GROW_DOCUMENTS_LOCAL === "1" ? row.invoice_number ?? undefined : undefined} assistanceHref={`/assistencia?${warranty}`} />
                    : <Link href={`/assistencia?${warranty}`} className="min-h-11 rounded-lg border border-[var(--line)] px-4 py-2.5 font-semibold text-[var(--link)] hover:bg-[var(--background)]">Abrir garantia</Link>)}
                  {row.current && <Link href={`/laboratorio/${row.current.id}`} className="text-[var(--link)] underline">Também no sistema: OS {row.current.number} · {STATUS_LABEL[row.current.status as OrderStatus] ?? row.current.status}</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {can(role, "settings.write") && <details className="lg-more"><summary>Importar histórico</summary><HistoryImport /></details>}
    </div>
  );
}
