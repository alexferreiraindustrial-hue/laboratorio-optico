import Link from "next/link";
import { dayLabel, parseSearch, PROVIDER_LABEL, type HistoryRow } from "@/lib/domain/supplier-history";
import { searchHistory } from "@/server/supplier-history";

type HintRow = Pick<HistoryRow, "provider" | "supplier_id" | "os_number" | "ordered_on" | "client_name" | "lenses">;

/** Quadro com os pedidos antigos (Grown e Zeiss) que batem com a busca. Sem link quando quem vê não abre garantia. */
export function HistoryHintList({ rows, q, linked = true }: { rows: HintRow[]; q: string; linked?: boolean }) {
  if (!rows.length) return null;
  const href = (value: string) => `/assistencia/historico?q=${encodeURIComponent(value)}`;
  return (
    <section aria-label="Pedidos antigos" className="no-print mb-3 rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">Pedidos antigos (Grown e Zeiss) · {rows.length >= 20 ? `${rows.length} ou mais` : rows.length} encontrado{rows.length > 1 ? "s" : ""}</p>
        {linked && <Link href={href(q)} className="text-sm font-semibold text-[var(--link)] hover:underline">Ver no histórico e abrir garantia →</Link>}
      </div>
      <ul className="mt-2 grid gap-1 text-sm">
        {rows.slice(0, 5).map((row) => {
          const text = (
            <>
              <span className="font-semibold">{row.os_number ? `OS ${row.os_number}` : `Pedido ${row.supplier_id}`}</span>
              {row.client_name ? ` · ${row.client_name}` : ""}
              <span className="text-[var(--muted)]"> · {dayLabel(row.ordered_on)} · {PROVIDER_LABEL[row.provider]}{row.lenses ? ` · ${row.lenses.slice(0, 60)}` : ""}</span>
            </>
          );
          return <li key={`${row.provider}-${row.supplier_id}`}>{linked ? <Link href={href(row.os_number ?? row.supplier_id)} className="hover:underline">{text}</Link> : text}</li>;
        })}
      </ul>
    </section>
  );
}

/** Para as telas do painel (usuário logado). */
export async function HistoryHint({ q }: { q?: string }) {
  if (!q || !parseSearch(q)) return null;
  const { rows } = await searchHistory(q);
  return <HistoryHintList rows={rows} q={q} />;
}
