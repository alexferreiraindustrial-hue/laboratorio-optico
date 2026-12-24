"use client";

import { ArrowLeft, CheckCircle2, ChevronDown, Clock3, Eye, Factory, MessageSquare, Stethoscope, PackageCheck, RefreshCw, Search, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { STATUS_LABEL, type OrderStatus } from "@/lib/domain/constants";
import { JOURNEY, forecastOrder, orderAtDoctor, formatForecastDate, journeyIndex, type Forecast, type Risk } from "@/lib/domain/forecast";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { dueDeltaLabel } from "@/lib/domain/urgency";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PortalDetail, PortalOrder as PortalOrderRow } from "@/server/portal";
import { sellerSignOut, submitSellerSessionMessage } from "@/server/seller-actions";
import { submitPortalMessage } from "@/server/portal-actions";
import { SELLER_PRODUCTION, SELLER_STAGES, sellerStage, sellerStageInfo, type SellerStageKey } from "@/lib/domain/portal-stages";
import { LensGauge, LensMark } from "./lens";
import { atDoctor, trackingLabel } from "@/lib/domain/acompanhamento";
import { lensProgress, type LabStatus } from "@/lib/domain/lens-progress";
import { countsLabTime, labTimeLabel } from "@/lib/domain/assistance";
import { zonedYmd } from "@/lib/domain/calendar";
import { sellerOrderMovedOnDay, sellerTracking } from "@/lib/domain/seller-tracking";
import { drawerWaitingFrame } from "@/lib/domain/operations";
import { Button, Feedback } from "./ui";

/** Ícone ilustrado do próprio sistema (public/icones). */
export function Picture({ name, size }: { name: string; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/icones/${name}.png`} alt="" aria-hidden width={size} height={size} className="lg-stage-icon shrink-0 object-contain" draggable={false} />;
}

/** No portal não temos as etapas internas; suavizamos o alerta durante a montagem. */
export function portalForecast(order: { status: string; due_at: string | null; frame_state?: string | null; lens_arrived_at?: string | null }): Forecast & { risk: Risk } {
  const status = order.status as OrderStatus;
  const result = forecastOrder({ status, dueAt: order.due_at, stepsDone: status === "em_montagem" ? 2 : 0, waitingFrame: drawerWaitingFrame(order) , atDoctor: orderAtDoctor(order) });
  // Lente na gaveta esperando a armação: o laboratório já fez a parte dele.
  if (result.risk === "aguardando_armacao") return { ...result, progress: 100 };
  if (result.risk === "risco" && (status === "em_montagem" || status === "em_correcao" || status === "em_conferencia")) {
    return { ...result, risk: "atencao" };
  }
  return result;
}

export function forecastLine(order: { status: string; due_at: string | null; entered_at: string; assistance_kind?: string | null }, forecast: Forecast) {
  switch (forecast.risk) {
    case "pronta":
      return { text: "Pronta para retirada", tone: "text-[var(--ok)]", icon: CheckCircle2 };
    case "aguardando_armacao":
      return { text: "Lente na gaveta · peça ao cliente para trazer a armação", tone: "text-[var(--link)]", icon: PackageCheck };
    case "entregue":
      return { text: "Entregue", tone: "text-[var(--fg-3b4650)]", icon: PackageCheck };
    case "cancelada":
      return { text: "OS cancelada", tone: "text-[var(--fg-6b7680)]", icon: Clock3 };
    case "atrasada":
      return { text: `${dueDeltaLabel(order.due_at, new Date(), order.status as OrderStatus)} · o laboratório está priorizando`, tone: "text-[var(--danger)]", icon: TriangleAlert };
    case "risco":
      return { text: `Pode passar do prazo (${formatForecastDate(order.due_at)}). Nova estimativa: ${formatForecastDate(forecast.projectedReadyAt)}`, tone: "text-[var(--danger)]", icon: TriangleAlert };
    case "atencao":
      return { text: `Prazo apertado · previsto para ${formatForecastDate(order.due_at)}`, tone: "text-[var(--warning)]", icon: Clock3 };
    case "sem_prazo":
      return { text: countsLabTime(order) ? labTimeLabel(order.entered_at) : "Sem prazo combinado", tone: "text-[var(--muted)]", icon: Clock3 };
    default:
      return { text: `Previsto para ${formatForecastDate(order.due_at)}`, tone: "text-[var(--muted)]", icon: Clock3 };
  }
}

export function Brand({ subtitle }: { subtitle: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LensMark size={36} />
      <div className="flex flex-col leading-tight">
        <span className="text-[15px] font-bold tracking-tight">Lab Gold</span>
        <span className="text-xs text-[var(--muted)]">{subtitle}</span>
      </div>
    </div>
  );
}

export function PortalHome({
  title,
  kind,
  token,
  orders,
  sellers,
  filters,
  error,
  basePath,
  sessionAccess = false,
}: {
  title: string;
  kind: "loja" | "vendedor";
  token: string;
  orders: PortalOrderRow[];
  sellers: { id: string; name: string }[];
  filters: Record<string, string | undefined>;
  error: string | null;
  basePath?: string;
  sessionAccess?: boolean;
}) {
  const showTracking = kind === "vendedor";
  const movedTodayOnly = showTracking && filters.hoje === "1";
  const today = zonedYmd(new Date());
  const movedToday = useMemo(() => orders.filter((order) => sellerOrderMovedOnDay(order, today)), [orders, today]);
  const visibleOrders = movedTodayOnly ? movedToday : orders;
  const enriched = useMemo(
    () => visibleOrders.map((order) => ({ order, forecast: portalForecast(order) })),
    [visibleOrders],
  );
  if (error) return <PortalDenied message={error} />;

  const doctor = enriched.filter((item) => atDoctor(item.order));
  const tracked = enriched.filter((item) => trackingLabel(item.order));
  const ready = enriched.filter((item) => item.forecast.risk === "pronta" && !atDoctor(item.order));
  const waitingFrame = enriched.filter((item) => item.forecast.risk === "aguardando_armacao");
  const active = enriched
    .filter((item) => !["pronta", "aguardando_armacao", "entregue", "cancelada"].includes(item.forecast.risk) && !atDoctor(item.order))
    .sort((a, b) => (a.order.due_at ?? "9999").localeCompare(b.order.due_at ?? "9999"));
  const closed = enriched.filter((item) => item.forecast.risk === "entregue" || item.forecast.risk === "cancelada");
  const inStage = (key: SellerStageKey) => active.filter((item) => sellerStage(item.order.status) === key).length;
  const alerts = active.filter((item) => item.forecast.risk === "atrasada" || item.forecast.risk === "risco");
  const base = basePath ?? `/acompanhar/${kind}/${token}`;
  const query = new URLSearchParams();
  for (const key of ["q", "status", "from", "to", "late", "ready"] as const) {
    if (filters[key]) query.set(key, filters[key]);
  }
  if (!movedTodayOnly) query.set("hoje", "1");
  const movedTodayHref = query.size ? `${base}?${query}` : base;
  const filtered = Boolean(movedTodayOnly || filters.q || filters.status || filters.from || filters.to || filters.late || filters.ready || filters.seller);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle={sessionAccess ? "Área do vendedor · somente seus serviços" : "Acompanhamento de serviços"} />
        {sessionAccess && <Link href="/vendedor/aniversariantes" className="inline-flex min-h-11 items-center rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">Aniversariantes</Link>}
        {sessionAccess ? <Link href="/vendedor/clientes" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-sm font-semibold text-[var(--accent-strong)]"><Users size={16} /> Meus clientes</Link> : null}
        {sessionAccess ? <form action={sellerSignOut}><Button type="submit" variant="secondary">Sair do acompanhamento</Button></form> : null}
        <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
          <RefreshCw size={13} /> Atualiza sozinho a cada minuto
        </span>
        <div id="theme-control" className="lab-theme-slot" />
      </header>
      <RefreshSoon />

      <section className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] px-4 py-4 sm:px-5">
        <p className="text-xs font-medium text-[var(--muted)]">{kind === "loja" ? "Loja" : "Vendedor"}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {showTracking ? <Link href={movedTodayHref} prefetch={false} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">
          {movedTodayOnly ? "Ver todas as OS" : `Mudou hoje (${movedToday.length})`}
        </Link> : null}
        {!movedTodayOnly ? <nav aria-label="Onde estão seus serviços" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StageTile href="#etapa-lentes" label="Esperando a lente" picture="lentes" value={inStage("lentes")} />
          <StageTile href="#etapa-bancada" label="Sendo montado" picture="bancada" value={inStage("bancada")} />
          <StageTile href={doctor.length ? "#no-medico" : "#etapa-conferencia"} label="Conferência / médico" picture="conferencia" value={doctor.length + inStage("conferencia")} />
          <StageTile href="#aguardando-armacao" label="Na gaveta · aguardando armação" picture="armacao" value={waitingFrame.length} tone="ok" />
          <StageTile href="#etapa-pronta" label="Prontas p/ retirar" picture="gaveta" value={ready.length} tone="ok" />
          <StageTile href={`${base}?late=1`} label="Atenção no prazo" picture="atencao" value={alerts.length} tone="late" />
          <StageTile href="#acompanhamento" label="Assistência" picture="montagem" value={tracked.length} />
          <StageTile href="#entregues" label="Entregues" picture="entregues" value={closed.filter((item) => item.forecast.risk === "entregue").length} />
        </nav> : null}
      </section>

      {alerts.length > 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--edge-f3c4be)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--fg-7a2a22)]">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
          <span>
            <strong className="text-[var(--danger)]">{alerts.length} serviço{alerts.length > 1 ? "s" : ""} pode{alerts.length > 1 ? "m" : ""} atrasar.</strong> O laboratório já
            foi alertado e está priorizando. Se precisar, mande um recado pela OS.
          </span>
        </div>
      ) : null}

      <form className="flex flex-col gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4">
        {movedTodayOnly ? <input type="hidden" name="hoje" value="1" /> : null}
        <div className="flex gap-2.5">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-[var(--muted)] focus-within:border-[var(--focus)]">
            <Search size={17} />
            <input name="q" defaultValue={filters.q} placeholder="Número da OS, do pedido ou nome do cliente" className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-[var(--ink)] shadow-none outline-none focus:shadow-none" />
          </label>
          <Button type="submit" className="h-11 px-5">Buscar</Button>
        </div>
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-[13px] font-semibold text-[var(--link)]">
            Mais filtros <ChevronDown size={15} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {kind === "loja" ? (
              <select name="seller" defaultValue={filters.seller ?? ""} className="h-10 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-sm">
                <option value="">Todos os vendedores</option>
                {sellers.map((seller) => <option key={seller.id} value={seller.id}>{seller.name}</option>)}
              </select>
            ) : null}
            <select name="status" defaultValue={filters.status ?? ""} className="h-10 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-sm">
              <option value="">Todas as situações</option>
              {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input name="from" type="date" defaultValue={filters.from} aria-label="Entrada a partir de" className="h-10 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-sm" />
            <input name="to" type="date" defaultValue={filters.to} aria-label="Entrada até" className="h-10 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-sm" />
          </div>
        </details>
        {filtered ? (
          <Link href={base} className="self-start text-[13px] font-semibold text-[var(--link)] hover:underline">Limpar filtros</Link>
        ) : null}
      </form>

      {visibleOrders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--muted)]">{movedTodayOnly ? "Nenhuma OS dos resultados desta busca teve movimentação no Lab Gold hoje." : "Nenhum serviço neste filtro."}</p>
      ) : null}

      {movedTodayOnly ? (
        <OrderSection id="mudou-hoje" title="Mudou hoje" hint="Entradas, recebimentos e mudanças de etapa registradas no Lab Gold." items={enriched} base={base} showTracking />
      ) : <>
      <OrderSection showTracking={showTracking} id="acompanhamento" title="Assistência e acompanhamento" hint="Garantias e problemas que o laboratório está resolvendo." picture={<Picture name="montagem" size={28} />} items={tracked} base={base} />
      <OrderSection showTracking={showTracking} id="aguardando-armacao" title="Na gaveta · aguardando armação" hint="A lente já está na gaveta. Peça ao cliente para trazer a armação." picture={<Picture name="armacao" size={28} />} items={waitingFrame} base={base} />
      <OrderSection showTracking={showTracking} id="etapa-pronta" title="Prontas · na gaveta" hint={sellerStageInfo("pronto").tip} picture={<Picture name="gaveta" size={28} />} items={ready} base={base} />
      <OrderSection showTracking={showTracking} id="no-medico" title="Prontas · no médico" hint="Pronto, mas foi para a conferência do médico. Volta para a gaveta quando for liberado." picture={<Picture name="conferencia" size={28} />} items={doctor} base={base} />
      {SELLER_PRODUCTION.map((key) => {
        const stage = SELLER_STAGES.find((item) => item.key === key)!;
        return <OrderSection showTracking={showTracking} key={key} id={`etapa-${key}`} title={stage.label} hint={stage.now} picture={<Picture name={key} size={28} />} items={active.filter((item) => sellerStage(item.order.status) === key)} base={base} />;
      })}
      <OrderSection showTracking={showTracking} id="entregues" title="Entregues e encerradas" picture={<Picture name="entregues" size={28} />} items={closed.slice(0, 30)} base={base} muted />
      </>}
    </div>
  );
}

export function Summary({ href, label, value, highlight, alert, picture }: { href: string; label: string; value: number; highlight?: boolean; alert?: boolean; picture?: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col gap-1 rounded-lg border px-3 py-2.5 transition-colors",
        alert ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]" : highlight ? "border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]" : "border-[var(--line)] bg-[var(--background)] text-[var(--ink)] hover:bg-[var(--surface-secondary)]",
      )}
    >
      <span className={cn("text-xs", alert ? "text-[var(--danger)]" : "text-[var(--muted)]")}>{label}</span>
      <span className="flex items-center justify-between gap-2"><span className="tabular text-[28px] font-semibold leading-none">{value}</span>{picture}</span>
    </Link>
  );
}

/** Etapa com ícone: o toque leva direto aos serviços que estão nela. */
function StageTile({ href, label, picture, value, tone }: { href: string; label: string; picture: string; value: number; tone?: "ok" | "late" }) {
  const look = !value ? "border-[var(--line)] opacity-70" : tone === "ok" ? "border-[var(--ok)] bg-[var(--ok-soft)]" : tone === "late" ? "border-[var(--danger)] bg-[var(--danger-soft)]" : "border-[var(--accent)] bg-[var(--accent-soft)]";
  const body = <><Picture name={picture} size={34} /><span className="min-w-0 flex-1 text-xs font-medium leading-tight text-[var(--muted)]">{label}</span><b className="tabular text-xl font-semibold text-[var(--ink)]">{value}</b></>;
  const box = cn("flex min-h-14 items-center gap-2 rounded-lg border px-2.5 py-2", look);
  if (!value) return <div className={box}>{body}</div>;
  return href.startsWith("#") ? <a href={href} className={cn(box, "hover:bg-[var(--background)]")}>{body}</a> : <Link href={href} className={cn(box, "hover:bg-[var(--background)]")}>{body}</Link>;
}

export function OrderSection({
  id,
  title,
  hint,
  picture,
  items,
  base,
  muted,
  query = "",
  showTracking = false,
}: {
  id?: string;
  title: string;
  hint?: string;
  /** Ícone ilustrado da etapa. */
  picture?: ReactNode;
  items: { order: PortalOrderRow; forecast: Forecast }[];
  base: string;
  muted?: boolean;
  query?: string;
  showTracking?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <section id={id} className="flex scroll-mt-4 flex-col gap-2.5">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
          {picture} {title} <span className="rounded-md bg-[var(--surface-secondary)] px-1.5 text-xs text-[var(--muted)]">{items.length}</span>
        </h2>
        {hint ? <p className="mt-0.5 text-[13px] text-[var(--muted)]">{hint}</p> : null}
      </div>
      <div className="grid gap-2.5 md:grid-cols-2">
        {items.map(({ order, forecast }) => (
          <OrderCard key={order.id} order={order} forecast={forecast} href={`${base}/os/${order.id}${query}`} muted={muted} showTracking={showTracking} />
        ))}
      </div>
    </section>
  );
}

/** Andamento da lente no laboratório externo, pela etapa registrada lá. */
function LensProgressBar({ lab }: { lab?: LabStatus | null }) {
  const progress = lensProgress(lab);
  if (!progress) return null;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span><span className="text-[var(--muted)]">Lente no laboratório · </span><b className={progress.ready ? "text-[var(--ok)]" : undefined}>{progress.label}</b></span>
        {progress.percent == null ? null : <b className="tabular">{progress.percent}%</b>}
      </div>
      {progress.percent == null ? null : (
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--line)]" role="progressbar" aria-label="Lente no laboratório" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full rounded-full", progress.ready ? "bg-[var(--ok)]" : "bg-[var(--accent)]")} style={{ width: `${progress.percent}%` }} />
        </div>
      )}
    </div>
  );
}

function MiniJourney({ status }: { status: string }) {
  const current = journeyIndex(status as OrderStatus);
  const delivered = status === "entregue";
  return (
    <div className="flex flex-col gap-1">
    <div className="flex items-center gap-1" aria-hidden>
      {JOURNEY.map((label, index) => (
        <span
          key={label}
          title={label}
          className={cn(
            "h-1.5 flex-1 rounded-full",
            index < current || delivered ? "bg-[var(--accent)]" : index === current ? "bg-[var(--accent)]/45" : "bg-[var(--line)]",
          )}
        />
      ))}
    </div>
    {!delivered && status !== "cancelado" ? <span className="text-[11px] font-medium text-[var(--muted)]">Etapa {Math.min(current, JOURNEY.length - 1) + 1} de {JOURNEY.length} · {JOURNEY[Math.min(current, JOURNEY.length - 1)]}</span> : null}
    </div>
  );
}

/** Frente do cartão: prazo do cliente, previsão do laboratório (ou chegada da lente) e pedido no laboratório. */
function frontFacts(order: { status: string; entered_at: string; completed_at?: string | null; assistance_kind?: string | null; due_at: string | null; lens_arrived_at?: string | null; lens_expected_at?: string | null; supplier_ref?: string | null }) {
  const open = !["entregue", "cancelado"].includes(order.status);
  const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
  // Assistência não tem prazo: o tempo no laboratório já aparece na linha de situação.
  const facts: [string, string][] = countsLabTime(order) ? [] : [["Prazo cliente", day(order.due_at)]];
  if (open && order.lens_arrived_at) facts.push(["Lente chegou", day(order.lens_arrived_at)]);
  else if (open && order.status === "aguardando_lentes") facts.push(["Previsão lab", order.lens_expected_at ? day(order.lens_expected_at) : "sem data"]);
  if (order.supplier_ref) facts.push(["Pedido lab", order.supplier_ref]);
  return facts;
}

function OrderCard({ order, forecast, href, muted, showTracking }: { order: PortalOrderRow; forecast: Forecast; href: string; muted?: boolean; showTracking?: boolean }) {
  const line = forecastLine(order, forecast);
  const LineIcon = line.icon;
  const urgent = order.priority === "critica";
  const tracking = showTracking ? sellerTracking(order) : null;
  const supplierForecast = order.lens_expected_at ? `Chegada prevista ${formatDate(order.lens_expected_at)}` : null;
  const showSupplierForecast = order.status === "aguardando_lentes" && !order.lens_arrived_at && supplierForecast;
  const displayedFacts = frontFacts(order).filter(([label]) => !tracking || label !== "Previsão lab");
  return (
    <Link
      href={href}
      className={cn(
        "flex flex-col gap-3 rounded-[var(--radius-panel)] border bg-[var(--surface)] p-4 transition-colors hover:bg-[var(--background)]",
        forecast.risk === "pronta" ? "border-[var(--edge-9fd5b4)]" : forecast.risk === "atrasada" || forecast.risk === "risco" ? "border-[var(--edge-f3c4be)]" : "border-[var(--line)]",
        muted && "opacity-80",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-mono text-xs font-medium text-[var(--link)]">
            {visibleOrderNumber(order)}
          </span>
          <span className="truncate text-base font-semibold">{order.client_name}</span>
        </div>
        <LensGauge value={forecast.progress} risk={forecast.risk} size={58} />
      </div>
      {tracking ? (
        <dl className="grid gap-2 rounded-xl bg-[var(--background)] px-3 py-2 text-[13px]">
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2">
            <dt className="font-medium text-[var(--muted)]">Fornecedor</dt><dd className="min-w-0 break-words font-semibold">{tracking.supplier ?? (showSupplierForecast || "Ver posição na OS")}</dd>
            {tracking.supplier && showSupplierForecast ? <dd className="col-start-2 text-xs text-[var(--muted)]">{supplierForecast}</dd> : null}
            {tracking.consultedAt ? <dd className="col-start-2 text-xs text-[var(--muted)]">Consultado em {formatDateTime(tracking.consultedAt)}</dd> : null}
            {!tracking.supplier && showSupplierForecast ? <dd className="col-start-2 text-xs text-[var(--link)]">Toque para ver a posição do fornecedor</dd> : null}
          </div>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 border-t border-[var(--line)] pt-2">
            <dt className="font-medium text-[var(--muted)]">Lab Gold</dt><dd className="min-w-0 break-words font-semibold">{tracking.internal}</dd>
          </div>
        </dl>
      ) : <>
        <MiniJourney status={order.status} />
        {order.status === "aguardando_lentes" && !order.lens_arrived_at ? <LensProgressBar lab={order.lab} /> : null}
      </>}
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {displayedFacts.map(([label, value]) => (
          <div key={label} className="flex gap-1"><dt className="text-[var(--muted)]">{label}</dt><dd className="font-semibold text-[var(--ink)]">{value}</dd></div>
        ))}
      </dl>
      {order.frame_state === "vta" && !["pronto", "entregue", "cancelado"].includes(order.status) ? (
        <span className="w-fit rounded-full bg-[#b7791f] px-2.5 py-1 text-xs font-bold text-white">{order.lens_arrived_at ? "Lente chegou · trazer armação" : "Cliente vai trazer a armação"}</span>
      ) : null}
      {trackingLabel(order) ? (
        <span className="flex items-start gap-1.5 text-[13px] font-semibold text-[var(--danger)]">
          <Eye size={15} className="mt-0.5 shrink-0" />
          <span>{order.assistance_kind ? "Assistência" : "Em acompanhamento"} · {trackingLabel(order)}{order.followup_note ? <span className="block font-normal text-[var(--muted)]">{order.followup_note}</span> : null}</span>
        </span>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
        {!tracking ? <span className="font-medium text-[var(--ink)]">{atDoctor(order) ? "Pronto · no médico" : sellerStageInfo(order.status).label}</span> : null}
        {urgent ? <span className="rounded-md bg-[var(--danger-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--danger)]">Urgente</span> : null}
      </div>
      <span className={cn("flex items-start gap-1.5 text-[13px] font-medium", line.tone)}>
        <LineIcon size={15} className="mt-0.5 shrink-0" />
        {line.text}
      </span>
      <span className="text-xs text-[var(--muted)]">
        Entrada {formatDate(order.entered_at)}
        {order.seller_name ? ` · ${order.seller_name}` : ""}
        {order.store_name ? ` · ${order.store_name}` : ""}
      </span>
    </Link>
  );
}

export function PortalOrder({
  kind,
  token,
  detail,
  error,
  basePath,
  sessionAccess = false,
  backLabel = "Meus serviços",
  readOnly = false,
}: {
  kind: "loja" | "vendedor";
  token: string;
  detail: PortalDetail | null;
  error: string | null;
  basePath?: string;
  sessionAccess?: boolean;
  backLabel?: string;
  readOnly?: boolean;
}) {
  if (error || !detail) return <PortalDenied message={error ?? "OS não encontrada."} />;
  const forecast = portalForecast(detail);
  const line = forecastLine(detail, forecast);
  const LineIcon = line.icon;
  const current = journeyIndex(detail.status as OrderStatus);
  const delivered = detail.status === "entregue";
  const reachedAt = new Map<number, string>();
  reachedAt.set(0, detail.entered_at);
  for (const item of detail.history) {
    const index = journeyIndex(item.to_status as OrderStatus);
    if (!reachedAt.has(index)) reachedAt.set(index, item.created_at);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href={basePath ?? `/acompanhar/${kind}/${token}`} className="flex items-center gap-1.5 text-sm font-semibold text-[var(--link)] hover:underline">
          <ArrowLeft size={16} /> {backLabel}
        </Link>
        <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><RefreshCw size={13} /> Ao vivo</span>
        <div id="theme-control" className="lab-theme-slot" />
      </header>
      <RefreshSoon />

      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-mono text-sm font-medium text-[var(--link)]">
              {visibleOrderNumber(detail)}
            </span>
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight">{detail.client_name}</h1>
            <p className="text-sm text-[var(--muted)]">{detail.service_description}</p>
          </div>
          <LensGauge value={forecast.progress} risk={forecast.risk} size={108} label="concluído" />
        </div>
        <div className={cn("flex items-start gap-2 rounded-xl px-3.5 py-3 text-sm font-medium", forecast.risk === "pronta" ? "bg-[var(--ok-soft)]" : forecast.risk === "atrasada" || forecast.risk === "risco" ? "bg-[var(--danger-soft)]" : forecast.risk === "atencao" ? "bg-[var(--warning-soft)]" : "bg-[var(--background)]", line.tone)}>
          <LineIcon size={18} className="mt-0.5 shrink-0" />
          {line.text}
        </div>
        {trackingLabel(detail) ? (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] px-3.5 py-3 text-sm">
            <Eye size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
            <p><b className="text-[var(--danger)]">{detail.assistance_kind ? "Assistência" : "Em acompanhamento"} · {trackingLabel(detail)}</b><span className="block">{detail.followup_note || "O laboratório está acompanhando este serviço para resolver o problema."}</span>
              {detail.assistance_origin_number ? <span className="block text-xs text-[var(--muted)]">OS original: {detail.assistance_origin_number}</span> : null}
              {detail.followup_since ? <span className="block text-xs text-[var(--muted)]">Desde {formatDateTime(detail.followup_since)}</span> : null}</p>
          </div>
        ) : null}
        {detail.frame_state === "vta" && !["pronto", "entregue", "cancelado"].includes(detail.status) ? (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-[#b7791f] bg-[#fdf3e2] px-3.5 py-3 text-sm text-[#5c3d0a]">
            <PackageCheck size={18} className="mt-0.5 shrink-0 text-[#b7791f]" />
            <p><b>{detail.lens_arrived_at ? "Lente na gaveta · cliente precisa trazer a armação" : "Cliente vai trazer a armação"}</b><span className="block">{detail.lens_arrived_at ? "A lente já chegou. Avise o cliente para trazer a armação; quando ela chegar, o óculos vai direto para a montagem." : "Serviço com armação do cliente (VTA). Lembre o cliente de trazer a armação para o laboratório montar."}</span></p>
          </div>
        ) : null}
        {readOnly && detail.status === "aguardando_lentes" && !detail.lens_arrived_at ? (
          <LensProgressBar lab={detail.supplier ? { stage: detail.supplier.last_stage, step: detail.supplier.history?.[0]?.description, dispatched_at: detail.supplier.dispatched_at } : null} />
        ) : null}
        {atDoctor(detail) ? (
          <div role="status" className="flex items-start gap-2 rounded-xl bg-[var(--accent-soft)] px-3.5 py-3 text-sm">
            <Stethoscope size={18} className="mt-0.5 shrink-0 text-[var(--link)]" />
            <p><b>Pronto, foi para o médico.</b> Assim que voltar liberado, fica na gaveta para retirar.</p>
          </div>
        ) : null}

        <ol className="flex flex-col">
          {JOURNEY.map((label, index) => {
            const done = index < current || delivered;
            const now = index === current && !delivered;
            const at = reachedAt.get(index);
            return (
              <li key={label} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold",
                      done ? "bg-[var(--accent)] text-[var(--on-accent,#fff)]" : now ? "bg-[var(--surface)] text-[var(--link)] ring-2 ring-[var(--focus)]" : "bg-[var(--surface-secondary)] text-[var(--muted)]",
                    )}
                  >
                    {done ? "✓" : index + 1}
                  </span>
                  {index < JOURNEY.length - 1 ? <span className={cn("min-h-5 w-0.5 flex-1", done ? "bg-[var(--accent)]" : "bg-[var(--line)]")} /> : null}
                </div>
                <div className="pb-4 pt-1">
                  <p className={cn("text-sm", now ? "font-semibold text-[var(--ink)]" : done ? "font-medium text-[var(--ink)]" : "text-[var(--muted)]")}>
                    {label}
                    {now ? <span className="ml-2 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--link)]">agora</span> : null}
                  </p>
                  {at && (done || now) ? <p className="text-xs text-[var(--muted)]">{formatDateTime(at)}</p> : null}
                  {now ? <p className="mt-1 text-[13px] text-[var(--ink)]">{sellerStageInfo(detail.status).now}{sellerStageInfo(detail.status).tip && !readOnly ? <span className="block text-[var(--muted)]">{sellerStageInfo(detail.status).tip}</span> : null}</p> : null}
                  {index === 4 && !done && !now && detail.due_at ? <p className="text-xs text-[var(--muted)]">Previsto {formatForecastDate(detail.due_at)}</p> : null}
                </div>
              </li>
            );
          })}
        </ol>

        <dl className="grid grid-cols-2 gap-3 border-t border-[var(--line)] pt-4 text-sm sm:grid-cols-4">
          <Info label="Entrada" value={formatDateTime(detail.entered_at)} />
          {countsLabTime(detail) ? <Info label="Tempo" value={labTimeLabel(detail.entered_at, detail.history.findLast((item) => item.to_status === "pronto")?.created_at)} /> : <Info label="Prazo" value={formatDateTime(detail.due_at)} />}
          <Info label="Vendedor" value={detail.seller_name || "—"} />
          <Info label="Loja" value={detail.store_name || "—"} />
        </dl>
      </section>

      <SupplierBox detail={detail} />
      {readOnly ? null : <MessageBox token={token} orderId={detail.id} kind={kind} messages={detail.messages} sessionAccess={sessionAccess} />}
    </div>
  );
}

/** Laboratório externo: etapa, previsão e envio vindos da integração com o fornecedor. */
function SupplierBox({ detail }: { detail: PortalDetail }) {
  const supplier = detail.supplier ?? null;
  const rows: [string, string | null | undefined][] = [
    ["Laboratório", detail.laboratory_name],
    ["Pedido no laboratório", detail.lens_supplier_ref || supplier?.order_ref],
    ["Previsão do laboratório", detail.lens_expected_at ? formatDateTime(detail.lens_expected_at) : null],
    ["Envio", supplier?.shipment_number],
    ["Etapa no laboratório", supplier?.last_stage],
    ["Data do pedido", supplier?.ordered_at],
    ["Previsão de entrega", supplier?.expected_delivery],
    ["Enviado", supplier?.dispatched_at],
    ["Faturado", supplier?.invoiced_at],
    ["Observação", supplier?.observation],
    ["Produto", supplier?.products?.join(" · ")],
  ];
  return (
    <details className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <Factory size={18} className="text-[var(--link)]" aria-hidden />
        <span className="flex-1"><b className="block text-[15px]">Laboratório externo</b><span className="text-xs text-[var(--muted)]">{supplier?.last_stage || "Etapa, previsão e envio do fornecedor"}</span></span>
        <ChevronDown size={18} className="transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        {rows.filter(([, value]) => value).map(([label, value]) => <Info key={label} label={label} value={value!} />)}
      </dl>
      {!supplier ? <p className="mt-3 text-sm text-[var(--muted)]">Ainda sem informações do laboratório externo. Quando a integração receber o pedido, a etapa, a previsão e o envio aparecem aqui.</p> : null}
      {supplier?.history?.length ? (
        <div className="mt-4">
          <p className="text-sm font-semibold">Últimas movimentações no laboratório</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            {supplier.history.map((item, index) => <li key={index}>{[item.description, item.local, [item.date, item.time].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</li>)}
          </ul>
        </div>
      ) : null}
      {supplier?.collected_at ? <p className="mt-3 text-xs text-[var(--muted)]">Consultado em {formatDateTime(supplier.collected_at)}</p> : null}
    </details>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--muted)]">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function MessageBox({
  token,
  orderId,
  kind,
  messages,
  sessionAccess = false,
}: {
  token: string;
  orderId: string;
  kind: string;
  messages: PortalDetail["messages"];
  sessionAccess?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold">
        <MessageSquare size={17} /> Conversa com o laboratório
      </h2>
      {messages.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Precisa de algo? Mande um recado — a equipe vê na hora no painel.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {messages.map((item) => (
            <li key={item.id} className="flex flex-col gap-1.5">
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[var(--accent)] px-3.5 py-2.5 text-sm text-white">
                <p className="whitespace-pre-wrap">{item.body}</p>
                <p className="mt-1 text-right text-xs text-[var(--on-accent)]">
                  {formatDateTime(item.created_at)} · {item.status === "novo" ? "enviado" : item.status === "visualizado" ? "visto" : "respondido"}
                </p>
              </div>
              {item.reply_body ? (
                <div className="mr-auto max-w-[85%] rounded-2xl rounded-bl-md bg-[var(--surface-secondary)] px-3.5 py-2.5 text-sm">
                  <p className="text-[11px] font-semibold text-[var(--link)]">Laboratório</p>
                  <p className="whitespace-pre-wrap">{item.reply_body}</p>
                  {item.replied_at ? <p className="mt-1 text-[11px] text-[var(--muted)]">{formatDateTime(item.replied_at)}</p> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const formData = new FormData(form);
          startTransition(async () => {
            const result = await (sessionAccess ? submitSellerSessionMessage(formData) : submitPortalMessage(formData));
            if (!result.ok) {
              setMessage(null);
              setError(result.message);
              return;
            }
            setError(null);
            setMessage(result.message);
            form.reset();
            router.refresh();
          });
        }}
      >
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="kind" value={kind} />
        <textarea
          name="body"
          required
          minLength={5}
          maxLength={800}
          placeholder="Ex.: cliente pediu para adiantar, troca de armação, dúvida no grau..."
          className="min-h-20 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--ink)] outline-none focus:border-[var(--focus)]"
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending} className="h-10 px-5">{pending ? "Enviando..." : "Enviar recado"}</Button>
          <Feedback error={error} message={message} />
        </div>
      </form>
    </section>
  );
}

export function PortalDenied({ message, loginHref = "/vendedor/login" }: { message: string; loginHref?: string }) {
  const seller = loginHref === "/vendedor/login";
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 px-4 py-20 text-center">
      <Brand subtitle="Acompanhamento de serviços" />
      <h1 className="mt-4 text-xl font-semibold">Acompanhamento indisponível</h1>
      <p className="text-sm text-[var(--muted)]">{message}</p>
      <Link href={loginHref} className="flex min-h-11 items-center font-semibold text-[var(--link)]">{seller ? "Entrar como vendedor" : "Entrar novamente"}</Link>
      {seller ? <p className="text-xs text-[var(--muted)]">Entre novamente com seu nome, código ou e-mail e senha, ou peça um novo link ao laboratório.</p> : null}
    </div>
  );
}

export function RefreshSoon() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
