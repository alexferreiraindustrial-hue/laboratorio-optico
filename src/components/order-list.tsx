import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { managerStage } from "@/lib/domain/manager";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { lensProgress } from "@/lib/domain/lens-progress";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ManagerOrder } from "@/server/manager";
import { forecastLine, portalForecast } from "./portal-view";

const GRID = "md:grid-cols-[6.5rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_5.5rem_1rem]";

/** Serviços em lista: uma linha por OS. No celular, a linha vira duas. */
export function OrderList({ title, picture, rows, base, query, stageLabel, showSeller }: {
  title: string; picture?: ReactNode; rows: ManagerOrder[]; base: string; query: string; stageLabel: (key: string) => string; showSeller: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
      <h2 className="flex items-center gap-2 px-4 py-3 text-sm font-semibold">
        {picture} {title} <span className="rounded-md bg-[var(--surface-secondary)] px-1.5 text-xs text-[var(--muted)]">{rows.length}</span>
      </h2>
      <div aria-hidden className={cn("hidden gap-3 border-t border-[var(--line)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--muted)] md:grid", GRID)}>
        <span>OS</span><span>Cliente</span><span>Etapa</span><span>Prazo</span><span>Entrada</span><span />
      </div>
      <ul>
        {rows.map((order) => {
          const line = forecastLine(order, portalForecast(order));
          const stage = managerStage(order);
          const lens = stage === "lentes" && !order.lens_arrived_at ? lensProgress(order.lab) : null;
          return (
            <li key={order.id} className="border-t border-[var(--line)]">
              <Link href={`${base}/os/${order.id}${query}`} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm hover:bg-[var(--background)]", GRID)}>
                <span className="order-2 text-right font-mono text-xs font-medium text-[var(--link)] md:order-none md:text-left">{visibleOrderNumber(order)}</span>
                <span className="min-w-0">
                  <b className="block truncate font-semibold" title={order.client_name}>{order.client_name}</b>
                  {showSeller && order.seller_name ? <span className="block truncate text-xs text-[var(--muted)]">{order.seller_name}</span> : null}
                </span>
                <span className="order-3 col-span-2 text-[13px] md:order-none md:col-span-1">{stageLabel(stage)}{lens?.percent != null ? <span className="tabular text-[var(--muted)]"> · {lens.percent}%</span> : null}</span>
                <span className={cn("order-4 col-span-2 flex items-start gap-1.5 text-[13px] font-medium md:order-none md:col-span-1", line.tone)}><line.icon size={15} aria-hidden className="mt-0.5 shrink-0" />{line.text.replace(" · o laboratório está priorizando", "")}</span>
                <span className="tabular hidden text-xs text-[var(--muted)] md:block">{formatDate(order.entered_at)}</span>
                <ChevronRight size={16} aria-hidden className="hidden text-[var(--muted)] md:block" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
