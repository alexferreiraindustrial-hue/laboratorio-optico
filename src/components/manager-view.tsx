"use client";

import { ChevronRight, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { MANAGER_STAGES, countStages, filterManagerOrders, groupBySeller, managerQuery, managerStage, type ManagerFilters, type StageCounts } from "@/lib/domain/manager";
import type { OrderStatus } from "@/lib/domain/constants";
import { SELLER_STAGES } from "@/lib/domain/portal-stages";
import { cn } from "@/lib/utils";
import type { ManagerOverview } from "@/server/manager";
import { managerSignOut } from "@/server/manager-actions";
import { Brand, OrderSection, RefreshSoon, Summary, portalForecast } from "./portal-view";
import { StageIcon } from "./production-visuals";
import { Button } from "./ui";

const SHORT: Record<string, string> = { lentes: "Lente", fila: "Fila", bancada: "Montagem", conferencia: "Médico", pronta: "Prontas" };
/** Cada etapa usa o ícone ilustrado que o sistema já mostra para o status. */
const STATUS: Record<string, OrderStatus> = { lentes: "aguardando_lentes", fila: "aguardando_montagem", bancada: "em_montagem", conferencia: "em_conferencia", pronta: "pronto", entregue: "entregue" };
const stageLabel = (key: string) => SELLER_STAGES.find((stage) => stage.key === key)?.label ?? key;
const EMPTY = "rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--muted)]";

const link = (filters: ManagerFilters) => `/gerente${managerQuery(filters)}`;

function resultText(total: number, filters: ManagerFilters) {
  const many = total === 1 ? "" : "s";
  const stage = filters.etapa === "atrasadas" ? ` atrasado${many}` : filters.etapa === "producao" ? " em produção" : "";
  return `${total} serviço${many}${stage}${filters.q?.trim() ? ` para “${filters.q.trim()}”` : ""}`;
}

/** Painel da gerente: geral, cada vendedora e a lista da etapa escolhida. Somente leitura. */
export function ManagerHome({ data, filters }: { data: ManagerOverview; filters: ManagerFilters }) {
  const groups = groupBySeller(data.sellers, data.orders);
  const seller = groups.find((group) => group.id === filters.v) ?? null;
  const v = seller?.id;
  const etapa = filters.etapa;
  const searching = Boolean(filters.q?.trim());
  const counts = seller?.counts ?? countStages(data.orders);
  const listing = Boolean(v || etapa || searching);
  const found = listing ? filterManagerOrders(data.orders, { v, etapa, q: filters.q }) : [];
  // Entregues só aparecem quando são pedidas ou encontradas na busca.
  const keys = etapa === "entregue" || searching ? [...MANAGER_STAGES, "entregue"] : MANAGER_STAGES;
  const sections = keys
    .map((key) => ({ key, items: found.filter((order) => managerStage(order) === key).map((order) => ({ order, forecast: portalForecast(order) })) }))
    .filter((section) => section.items.length);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle={`Gerente · ${data.name}`} />
        <div className="flex items-center gap-2">
          <form action={managerSignOut}><Button type="submit" variant="secondary">Sair</Button></form>
          <div id="theme-control" className="lab-theme-slot min-h-11 min-w-11 items-center justify-end md:min-h-9 md:min-w-9" />
        </div>
      </header>
      <RefreshSoon />

      <section className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--muted)]">{seller ? "Vendedora" : "Geral"}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{seller ? seller.name : "Todas as vendedoras"}</h1>
          </div>
          {seller ? <Link href="/gerente" className="flex min-h-11 items-center text-sm font-semibold text-[var(--link)]">Ver todas</Link> : null}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Summary href={link({ v, etapa: "producao" })} label="Em produção" value={counts.production} picture={<StageIcon status="em_montagem" size={36} />} />
          <Summary href={link({ v, etapa: "atrasadas" })} label="Atrasadas" value={counts.late} alert={counts.late > 0} picture={<StageIcon status="em_correcao" size={36} />} />
          <Summary href={link({ v, etapa: "pronta" })} label="Prontas p/ retirar" value={counts.stages.pronta} highlight={counts.stages.pronta > 0} picture={<StageIcon status="pronto" size={36} />} />
          <Summary href={link({ v, etapa: "entregue" })} label="Entregues · 30 dias" value={counts.delivered} picture={<StageIcon status="entregue" size={36} />} />
        </div>
        <nav aria-label="Etapas no laboratório" className="mt-2.5">
          <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
            {MANAGER_STAGES.filter((key) => key !== "pronta").map((key) => (
              <li key={key}>
                <Link href={link({ v, etapa: etapa === key ? undefined : key })} aria-current={etapa === key ? "true" : undefined}
                  className={cn("flex min-h-11 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-[var(--background)]", etapa === key ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)]")}>
                  <StageIcon status={STATUS[key]} size={30} /><span className="min-w-0 flex-1 text-[var(--muted)]">{stageLabel(key)}</span><b className="tabular">{counts.stages[key]}</b>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      <form action="/gerente" className="flex gap-2.5">
        {v ? <input type="hidden" name="v" value={v} /> : null}
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-[var(--muted)] focus-within:border-[var(--focus)]">
          <Search size={17} aria-hidden className="shrink-0" />
          <span className="sr-only">Buscar serviço</span>
          <input key={filters.q ?? ""} name="q" defaultValue={filters.q} placeholder="Número da OS ou nome do cliente" className="min-w-0 flex-1 border-0 bg-transparent text-base text-[var(--ink)] shadow-none outline-none focus:shadow-none" />
        </label>
        <Button type="submit" className="h-11 px-5">Buscar</Button>
      </form>

      {listing ? (
        <>
          {etapa || searching ? (
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-[var(--muted)]" role="status">
              <span>{resultText(found.length, filters)}</span>
              <Link href={link({ v })} className="flex min-h-11 items-center font-semibold text-[var(--link)]">Limpar filtro</Link>
            </p>
          ) : null}
          {sections.map(({ key, items }) => (
            <OrderSection key={key} title={stageLabel(key)} picture={<StageIcon status={STATUS[key]} size={26} />} items={items} base="/gerente" query={managerQuery({ v, etapa, q: filters.q })} muted={key === "entregue"} />
          ))}
          {sections.length ? null : <p className={EMPTY}>Nenhum serviço aqui.</p>}
        </>
      ) : (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-sm font-semibold">Por vendedora</h2>
          <div className="grid gap-2.5 md:grid-cols-2">
            {groups.map((group) => <SellerCard key={group.id} href={link({ v: group.id })} name={group.name} counts={group.counts} />)}
          </div>
          {groups.length ? null : <p className={EMPTY}>Nenhuma vendedora cadastrada.</p>}
        </section>
      )}
    </div>
  );
}

function SellerCard({ href, name, counts }: { href: string; name: string; counts: StageCounts }) {
  return (
    <Link href={href} className={cn("flex flex-col gap-3 rounded-[var(--radius-panel)] border bg-[var(--surface)] p-4 transition-colors hover:bg-[var(--background)]", counts.late ? "border-[var(--edge-f3c4be)]" : "border-[var(--line)]")}>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-base font-semibold">{name}</span>
        {counts.late ? <span className="flex shrink-0 items-center gap-1 rounded-md bg-[var(--danger-soft)] px-1.5 py-0.5 text-xs font-semibold text-[var(--danger)]"><TriangleAlert size={13} aria-hidden />{counts.late} atrasada{counts.late === 1 ? "" : "s"}</span> : null}
        <span className="shrink-0 text-sm text-[var(--muted)]">{counts.total} OS</span>
        <ChevronRight size={17} className="shrink-0 text-[var(--muted)]" aria-hidden />
      </span>
      <dl className="grid grid-cols-5 gap-1.5 text-center">
        {MANAGER_STAGES.map((key) => (
          <div key={key} className={cn("flex min-w-0 flex-col items-center rounded-lg px-0.5 py-1.5", !counts.stages[key] ? "bg-[var(--background)]" : key === "pronta" ? "bg-[var(--ok-soft)]" : "bg-[var(--accent-soft)]")}>
            <dt className="flex flex-col items-center gap-0.5 text-[11px] leading-tight text-[var(--muted)]"><StageIcon status={STATUS[key]} size={28} />{SHORT[key]}</dt>
            <dd className={cn("tabular text-lg font-semibold leading-tight", !counts.stages[key] && "text-[var(--muted)]")}>{counts.stages[key]}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}
