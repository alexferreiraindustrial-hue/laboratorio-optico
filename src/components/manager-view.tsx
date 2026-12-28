"use client";

import { ArrowLeft, ChevronRight, LayoutGrid, List, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { DUE_GROUPS, MANAGER_STAGES, MANAGER_VIEWS, NO_SELLER, countStages, dueGroup, filterManagerOrders, groupBySeller, isOpen, isReady, managerLate, managerQuery, managerStage, type ManagerFilters, type StageCounts } from "@/lib/domain/manager";
import { SELLER_STAGES } from "@/lib/domain/portal-stages";
import { cn } from "@/lib/utils";
import type { ManagerOrder, ManagerOverview } from "@/server/manager";
import { managerSignOut } from "@/server/manager-actions";
import { OrderList } from "./order-list";
import { Brand, OrderSection, Picture, RefreshSoon, Summary, portalForecast } from "./portal-view";
import { Button } from "./ui";

const SHORT: Record<string, string> = { lentes: "Lente", percurso: "Percurso", cliente: "Sem armação", bancada: "Montagem", conferencia: "Médico", pronta: "Prontas" };
/** Cada etapa usa um dos ícones ilustrados do próprio sistema (public/icones). */
const PICTURE: Record<string, string> = { lentes: "lentes", percurso: "lensometro", cliente: "armacao", bancada: "bancada", conferencia: "conferencia", pronta: "gaveta", entregue: "entregues" };
const VIEW_PICTURE: Record<string, string> = { vendedoras: "gaveta", etapas: "bancada", prazos: "atencao", assistencias: "montagem" };
const LABEL: Record<string, string> = { percurso: "Lente pronta · a caminho", cliente: "Na gaveta · aguardando armação" };
const stageLabel = (key: string) => LABEL[key] ?? SELLER_STAGES.find((stage) => stage.key === key)?.label ?? key;

const EMPTY = "rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--muted)]";

function resultText(total: number, filters: ManagerFilters) {
  const many = total === 1 ? "" : "s";
  const stage = filters.etapa === "atrasadas" ? ` atrasado${many}` : filters.etapa === "producao" ? " em produção" : filters.etapa === "prontas" ? ` pronto${many} na gaveta` : "";
  return `${total} serviço${many}${stage}${filters.q?.trim() ? ` para “${filters.q.trim()}”` : ""}`;
}

/** Na lista: atrasados primeiro, depois pelo prazo mais próximo; prontos no fim. */
function sortForList(rows: ManagerOrder[]) {
  const rank = (row: ManagerOrder) => (managerLate(row) ? 0 : isReady(row) ? 2 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));
}

type Section = { key: string; title: string; picture?: string; rows: ManagerOrder[] };

/** Separa as OS do jeito escolhido: por prazo, só assistências ou por etapa. */
function sectionsFor(view: string, rows: ManagerOrder[], withDelivered: boolean): Section[] {
  if (view === "prazos") return DUE_GROUPS.map(({ key, label }) => ({ key, title: label, rows: rows.filter((row) => dueGroup(row) === key) }));
  if (view === "assistencias") {
    // A que está há mais tempo no laboratório vem primeiro.
    const all = rows.filter((row) => row.assistance_kind).sort((a, b) => a.entered_at.localeCompare(b.entered_at));
    return [
      { key: "abertas", title: "Assistências no laboratório", picture: "montagem", rows: all.filter(isOpen) },
      { key: "prontas", title: "Assistências prontas", picture: "gaveta", rows: all.filter(isReady) },
      { key: "tratando", title: "Outros serviços em acompanhamento", picture: "lensometro", rows: rows.filter((row) => !row.assistance_kind && row.followup_reason && row.status !== "entregue") },
      { key: "entregue", title: "Assistências entregues · 30 dias", picture: "entregues", rows: all.filter((row) => row.status === "entregue") },
    ];
  }
  return (withDelivered ? [...MANAGER_STAGES, "entregue"] : MANAGER_STAGES).map((key) => ({ key, title: stageLabel(key), picture: PICTURE[key], rows: rows.filter((row) => managerStage(row) === key) }));
}

/** Painel da gerente: geral, cada vendedora e a lista da etapa escolhida. Somente leitura. */
export function ManagerHome({ data, filters, history, marketing }: { data: ManagerOverview; filters: ManagerFilters; history?: React.ReactNode; marketing?: boolean }) {
  const groups = groupBySeller(data.sellers, data.orders);
  const seller = groups.find((group) => group.id === filters.v) ?? null;
  const v = seller?.id;
  const etapa = filters.etapa;
  const modo = filters.modo === "lista" ? "lista" : undefined;
  // O modo escolhido (lista ou cartões) acompanha todos os botões.
  const link = (next: ManagerFilters) => `/gerente${managerQuery({ modo, ...next })}`;
  const searching = Boolean(filters.q?.trim());
  const counts = seller?.counts ?? countStages(data.orders);
  const chosen = MANAGER_VIEWS.find((item) => item.key === filters.ver)?.key ?? "vendedoras";
  const ver = chosen === "vendedoras" ? undefined : chosen;
  const listing = Boolean(ver || v || etapa || searching);
  const found = listing ? filterManagerOrders(data.orders, { v, etapa, q: filters.q }) : [];
  // Entregues só aparecem quando são pedidas ou encontradas na busca.
  // Escolher uma etapa ou buscar mostra por etapa, salvo quando a visualização é de prazo ou assistência.
  const query = managerQuery({ ver, modo, v, etapa, q: filters.q });
  const sections = sectionsFor(chosen, found, etapa === "entregue" || searching).filter((section) => section.rows.length);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle={`${marketing ? "Marketing" : "Gerente"} · ${data.name}`} />
        <div className="flex flex-wrap items-center gap-2">
          {marketing ? <Link href="/gerente/mensagens" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">Mandar mensagem</Link> : null}
          <Link href="/gerente/aniversariantes" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">Aniversariantes</Link>
          <Link href="/gerente/clientes" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-sm font-semibold text-[var(--accent-strong)]">Clientes das vendedoras</Link>
          <form action={managerSignOut}><Button type="submit" variant="secondary">Sair</Button></form>
          <div id="theme-control" className="lab-theme-slot min-h-11 min-w-11 items-center justify-end md:min-h-9 md:min-w-9" />
        </div>
      </header>
      <RefreshSoon />

      <section className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] px-4 py-4 sm:px-5">
        {seller ? (
          <div className="mb-3 flex flex-col gap-2">
            <Link href={link({ ver })} className="flex min-h-11 w-fit items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)] hover:bg-[var(--background)]"><ArrowLeft size={17} aria-hidden />Voltar para todas</Link>
            <nav aria-label="Trocar de vendedora" className="flex gap-1.5 overflow-x-auto pb-1">
              {[...groups].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((group) => (
                <Link key={group.id} href={link({ ver, v: group.id })} aria-current={group.id === v ? "true" : undefined}
                  className={cn("flex min-h-11 shrink-0 items-center rounded-lg border px-3 text-sm", group.id === v ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--link)]" : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--background)]")}>{group.name}</Link>
              ))}
            </nav>
          </div>
        ) : null}
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--muted)]">{seller ? (seller.manager ? "Gestora · assistências" : "Vendedora") : "Geral"}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{seller ? seller.name : "Todas as vendedoras"}</h1>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Summary href={link({ v, etapa: "producao" })} label="Em produção" value={counts.production} picture={<Picture name="bancada" size={36} />} />
          <Summary href={link({ v, etapa: "atrasadas" })} label="Atrasadas" value={counts.late} alert={counts.late > 0} picture={<Picture name="atencao" size={36} />} />
          <Summary href={link({ v, etapa: "prontas" })} label="Prontas na gaveta" value={counts.ready} highlight={counts.ready > 0} picture={<Picture name="gaveta" size={36} />} />
          <Summary href={link({ v, etapa: "entregue" })} label="Entregues · 30 dias" value={counts.delivered} picture={<Picture name="entregues" size={36} />} />
        </div>
        <nav aria-label="Etapas no laboratório" className="mt-2.5">
          <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
            {MANAGER_STAGES.filter((key) => key !== "pronta").map((key) => (
              <li key={key}>
                <Link href={link({ v, etapa: etapa === key ? undefined : key })} aria-current={etapa === key ? "true" : undefined}
                  className={cn("flex min-h-11 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-[var(--background)]", etapa === key ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)]")}>
                  <Picture name={PICTURE[key]} size={30} /><span className="min-w-0 flex-1 text-[var(--muted)]">{stageLabel(key)}</span><b className="tabular">{counts.stages[key]}</b>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      <nav aria-label="Como ver os serviços" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {MANAGER_VIEWS.map((item) => (
          <Link key={item.key} href={link({ ver: item.key === "vendedoras" ? undefined : item.key, v: item.key === "vendedoras" ? undefined : v })} aria-current={chosen === item.key ? "page" : undefined}
            className={cn("flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-semibold", chosen === item.key ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--link)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--background)]")}>
            <Picture name={VIEW_PICTURE[item.key]} size={24} />{item.label}
          </Link>
        ))}
      </nav>

      <form action="/gerente" className="flex gap-2.5">
        {ver ? <input type="hidden" name="ver" value={ver} /> : null}
        {modo ? <input type="hidden" name="modo" value={modo} /> : null}
        {v ? <input type="hidden" name="v" value={v} /> : null}
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-[var(--muted)] focus-within:border-[var(--focus)]">
          <Search size={17} aria-hidden className="shrink-0" />
          <span className="sr-only">Buscar serviço</span>
          <input key={filters.q ?? ""} name="q" defaultValue={filters.q} placeholder="Número da OS ou nome do cliente" className="min-w-0 flex-1 border-0 bg-transparent text-base text-[var(--ink)] shadow-none outline-none focus:shadow-none" />
        </label>
        <Button type="submit" className="h-11 px-5">Buscar</Button>
      </form>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">{listing ? "Serviços" : "Por vendedora"}</p>
        <div role="group" aria-label="Modo de exibição" className="flex rounded-xl border border-[var(--line)] bg-[var(--surface)] p-0.5">
          {([[undefined, "Cartões", LayoutGrid], ["lista", "Lista", List]] as const).map(([key, label, Icon]) => (
            <Link key={label} href={link({ ver, modo: key, v, etapa, q: filters.q })} scroll={false} aria-current={modo === key ? "true" : undefined}
              className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold", modo === key ? "bg-[var(--accent-soft)] text-[var(--link)]" : "text-[var(--muted)]")}><Icon size={16} aria-hidden />{label}</Link>
          ))}
        </div>
      </div>

      {history}

      {listing ? (
        <>
          {etapa || searching ? (
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-[var(--muted)]" role="status">
              <span>{resultText(found.length, filters)}</span>
              <Link href={link({ ver, v })} className="flex min-h-11 items-center font-semibold text-[var(--link)]">Limpar filtro</Link>
            </p>
          ) : null}
          {sections.map(({ key, title, picture, rows }) => modo ? (
            <OrderList key={key} title={title} picture={picture ? <Picture name={picture} size={26} /> : undefined} rows={rows} base="/gerente" query={query} stageLabel={stageLabel} showSeller={!v} />
          ) : (
            <OrderSection key={key} title={title} picture={picture ? <Picture name={picture} size={26} /> : undefined} items={rows.map((order) => ({ order, forecast: portalForecast(order) }))} base="/gerente" query={query} muted={key === "entregue"} />
          ))}
          {sections.length ? null : <p className={EMPTY}>Nenhum serviço aqui.</p>}
        </>
      ) : modo ? (
        <>
          {groups.map((group) => ({ group, rows: data.orders.filter((order) => (order.seller_id ?? NO_SELLER) === group.id && order.status !== "entregue" && order.status !== "cancelado") })).filter(({ rows }) => rows.length).map(({ group, rows }) => (
            <OrderList key={group.id} title={group.name} rows={sortForList(rows)} base="/gerente" query={query} stageLabel={stageLabel} showSeller={false} />
          ))}
          {counts.total ? null : <p className={EMPTY}>Nenhum serviço aqui.</p>}
        </>
      ) : (
        <section className="flex flex-col gap-2.5">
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
      <dl className="grid grid-cols-3 gap-1.5 text-center sm:grid-cols-6">
        {MANAGER_STAGES.map((key) => (
          <div key={key} className={cn("flex min-w-0 flex-col items-center rounded-lg px-0.5 py-1.5", !counts.stages[key] ? "bg-[var(--background)]" : key === "pronta" || key === "cliente" ? "bg-[var(--ok-soft)]" : "bg-[var(--accent-soft)]")}>
            <dt className="flex flex-col items-center gap-0.5 text-[11px] leading-tight text-[var(--muted)]"><Picture name={PICTURE[key]} size={28} />{SHORT[key]}</dt>
            <dd className={cn("tabular text-lg font-semibold leading-tight", !counts.stages[key] && "text-[var(--muted)]")}>{counts.stages[key]}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}
