import { drawerWaitingFrame } from "@/lib/domain/operations";
import {ClientFollowupNotice} from "./client-followup-notice";
import Link from "next/link";
import {hasProductionOverview} from "@/lib/domain/simple-nav";
import {StageTiles, type StageTile} from "@/components/stage-tiles";
import { inTransit } from "@/lib/domain/lens-progress";
import { loadSupplierPositions } from "@/server/supplier-orders";
import { LensProgressBar } from "./supplier-position-chip";
import { StatusBadge } from "@/components/status-badge";
import { Button, Panel, PanelHeader, Select } from "@/components/ui";
import { addDays, dayRange, monthRange, weekRange, zonedStart, zonedYmd } from "@/lib/domain/calendar";
import { QUEUE_STATUSES, STATUS_LABEL, type OrderStatus } from "@/lib/domain/constants";
import { countCompleted, dailySeries, goalPercent, projectProduction, type ProductionOrder } from "@/lib/domain/production";
import { stockTone } from "@/lib/domain/stock";
import { dueDeltaLabel, type Urgency } from "@/lib/domain/urgency";
import { formatDate, formatNumber, formatPercent } from "@/lib/format";
import type { StockRow } from "@/lib/types";
import { NotifySeller, RiskChip } from "@/components/forecast-ui";
import { forecastOrder, formatForecastDate, sellerUpdateMessage, whatsappLink } from "@/lib/domain/forecast";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { doctorMarks, followupMarks, loadCatalogs, stepsDoneByOrder } from "@/server/queries";
import { redirect } from "next/navigation";
import { requireProfile } from "@/server/session";
import { isSimpleMode } from "@/server/view-mode";

type Period = "hoje" | "semana" | "mes" | "periodo";
export type DashboardFilters = { period?: string; from?: string; to?: string; laboratory?: string };

const PERIODS: { key: Period; label: string }[] = [
  { key: "hoje", label: "Hoje" },
  { key: "semana", label: "Semana" },
  { key: "mes", label: "Mês" },
  { key: "periodo", label: "Período" },
];

type OpenOrder = {
  id: string;
  number: string;
  client_name: string;
  external_order_id: string | null;
  store_name: string | null;
  seller_id: string | null;
  seller_name: string | null;
  due_at: string | null;
  status: OrderStatus;
  urgency: Urgency;
  laboratory_id: string | null;
  laboratory_name: string | null;
  lens_expected_at: string | null;
};

export default async function ProductionDashboard({
  searchParams,
  session,
}: {
  searchParams: Promise<DashboardFilters>;
  session?: Awaited<ReturnType<typeof requireProfile>>;
}) {
  const filters = await searchParams;
  const { supabase, profile } = session ?? await requireProfile();
  // Operators retain the quick home; management always sees the new overview.
  if (!hasProductionOverview(profile.role) && await isSimpleMode(profile.role)) redirect("/inicio");
  const now = new Date();
  const day = dayRange(now);
  const week = weekRange(now);
  const month = monthRange(now);
  const period: Period = (["hoje", "semana", "mes", "periodo"] as const).includes(filters.period as Period)
    ? (filters.period as Period)
    : filters.from || filters.to
      ? "periodo"
      : "mes";
  const custom = {
    start: filters.from ? zonedStart(filters.from) : month.start,
    end: filters.to ? zonedStart(addDays(filters.to, 1)) : month.end,
  };
  const range = period === "hoje" ? day : period === "semana" ? week : period === "mes" ? month : custom;
  const periodStart = range.start;
  const periodEnd = range.end;
  const lab = filters.laboratory || null;

  const [catalogs, ordersResult, openResult, goalsResult, qualityResult, stockResult] = await Promise.all([
    loadCatalogs(),
    supabase.from("service_orders").select("id, status, entered_at, completed_at, due_at, laboratory_id"),
    supabase
      .from("orders_enriched")
      .select("id, number, client_name, external_order_id, store_name, seller_id, seller_name, due_at, status, urgency, laboratory_id, laboratory_name, lens_expected_at")
      .in("status", QUEUE_STATUSES)
      .order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("production_goals").select("*").order("valid_from", { ascending: false }),
    supabase
      .from("quality_occurrences")
      .select("id, order_id, status, occurred_at, quality_categories(name)")
      .gte("occurred_at", periodStart.toISOString())
      .lt("occurred_at", periodEnd.toISOString()),
    supabase.from("lens_prescription_stock").select("id, public_code, current_qty, min_qty, ideal_qty").eq("active", true),
  ]);
  const weekdays = (catalogs.settings.schedule?.weekdays as number[] | undefined) ?? [1, 2, 3, 4, 5];

  const normalized: ProductionOrder[] = (ordersResult.data ?? [])
    .map((order) => ({
      id: order.id,
      status: order.status,
      enteredAt: order.entered_at,
      completedAt: order.completed_at,
      dueAt: order.due_at,
      laboratoryId: order.laboratory_id,
    }))
    .filter((order) => !lab || order.laboratoryId === lab);
  const open = ((openResult.data ?? []) as OpenOrder[]).filter((order) => !lab || order.laboratory_id === lab);

  const todayYmd = zonedYmd(now);
  function goalFor(scope: "daily" | "weekly" | "monthly") {
    const rows = (goalsResult.data ?? []).filter((goal) => goal.scope === scope && goal.valid_from <= todayYmd);
    const specific = lab ? rows.find((goal) => goal.laboratory_id === lab) : null;
    return ((specific ?? rows.find((goal) => !goal.laboratory_id))?.target ?? null) as number | null;
  }
  const dailyGoal = goalFor("daily");
  const weeklyGoal = goalFor("weekly");
  const monthlyGoal = goalFor("monthly");
  const doneToday = countCompleted(normalized, day.start, day.end);
  const doneWeek = countCompleted(normalized, week.start, week.end);
  const doneMonth = countCompleted(normalized, month.start, month.end);
  const donePeriod = countCompleted(normalized, periodStart, periodEnd);
  const periodGoal = period === "hoje" ? dailyGoal : period === "semana" ? weeklyGoal : period === "mes" ? monthlyGoal : null;
  const projection = projectProduction({ completed: donePeriod, goal: periodGoal, periodStart, periodEnd, now, weekdays });

  // VTA com a lente na gaveta: só falta o cliente trazer a armação; não conta atraso e aparece como pronto.
  const marks = await followupMarks(open.map((order) => order.id));
  const waitingFrame = (order: OpenOrder) => drawerWaitingFrame({ status: order.status, frame_state: marks.get(order.id)?.frame, lens_arrived_at: marks.get(order.id)?.lensArrived });
  const doctor = await doctorMarks(open.map((order) => order.id));
  // No médico: prazo pode ter passado, mas a OS já está pronta. Não entra nas atrasadas.
  const isLate = (order: OpenOrder) => !waitingFrame(order) && !doctor.has(order.id) && !!order.due_at && new Date(order.due_at).getTime() < now.getTime();
  const isToday = (order: OpenOrder) => !waitingFrame(order) && !!order.due_at && !isLate(order) && zonedYmd(new Date(order.due_at)) === todayYmd;

  const quality = qualityResult.data ?? [];
  const openQuality = quality.filter((item) => item.status === "aberta" || item.status === "em_tratamento");
  const openQualityOrders = new Set(openQuality.map((item) => item.order_id));

  // Posição da lente pela consulta do laboratório: "em percurso" é expedida lá e ainda não recebida aqui.
  const positions = await loadSupplierPositions(supabase, open.filter((order) => order.status === "aguardando_lentes").map((order) => order.id).slice(0, 400));
  const traveling = (order: OpenOrder) => order.status === "aguardando_lentes" && !waitingFrame(order) && inTransit(positions.get(order.id));
  const group = (match: (order: OpenOrder) => boolean) => {
    const list = open.filter(match);
    return { count: list.length, late: list.filter(isLate).length };
  };
  const bench = group((order) => ["aguardando_montagem", "em_montagem", "em_correcao"].includes(order.status) && !waitingFrame(order));
  const fixing = open.filter((order) => order.status === "em_correcao" && !waitingFrame(order)).length;
  const tiles: StageTile[] = [
    { label: "No laboratório", icon: "lentes", href: "/lentes", ...group((order) => order.status === "aguardando_lentes" && !waitingFrame(order) && !traveling(order)) },
    { label: "Em percurso", icon: "multifocal", href: "/lentes?ver=percurso", ...group(traveling) },
    { label: "Na montagem", icon: "bancada", href: "/montagem", ...bench, note: fixing ? `${fixing} em correção` : undefined },
    { label: "No médico", icon: "conferencia", href: "/laboratorio/fila/em_conferencia", count: group((order) => order.status === "em_conferencia" && !waitingFrame(order)).count, late: 0 },
    { label: "Esperando armação", icon: "gaveta", href: "/lentes?ver=armacao", count: group(waitingFrame).count, late: 0 },
    { label: "Prontas", icon: "entregues", href: "/laboratorio/fila/pronto", count: group((order) => order.status === "pronto" && !waitingFrame(order)).count, late: 0 },
  ];

  const stepsDone = await stepsDoneByOrder(open.map((order) => order.id));
  const sellerById = new Map(catalogs.sellers.map((seller) => [seller.id, seller]));
  const RISK_ORDER: Record<string, number> = { atrasada: 0, risco: 1, atencao: 2 };
  const radar = open
    .map((order) => ({ order, forecast: forecastOrder({ status: order.status, dueAt: order.due_at, lensExpectedAt: order.lens_expected_at, stepsDone: stepsDone.get(order.id) ?? 0, now, waitingFrame: waitingFrame(order), atDoctor: doctor.has(order.id) }) }))
    .filter(({ order, forecast }) => forecast.risk in RISK_ORDER || openQualityOrders.has(order.id) || isToday(order))
    .sort((a, b) => (RISK_ORDER[a.forecast.risk] ?? 3) - (RISK_ORDER[b.forecast.risk] ?? 3) || (a.forecast.slackHours ?? 0) - (b.forecast.slackHours ?? 0));
  const attention = radar.slice(0, 10).map(({ order, forecast }) => {
    const seller = order.seller_id ? sellerById.get(order.seller_id) : undefined;
    const message = sellerUpdateMessage({
      sellerName: seller?.name ?? order.seller_name,
      number: visibleOrderNumber(order),
      clientName: order.client_name,
      status: order.status,
      dueAt: order.due_at,
      forecast,
      externalOrderId: order.external_order_id,
    });
    const deadline =
      forecast.risk === "atrasada"
        ? dueDeltaLabel(order.due_at, now, order.status)
        : forecast.risk === "risco"
          ? `Vence ${formatForecastDate(order.due_at)} · estimativa ${formatForecastDate(forecast.projectedReadyAt)}`
          : isToday(order)
            ? `Vence hoje, ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(order.due_at!))}`
            : forecast.reason;
    return {
      ...order,
      forecast,
      reason: openQualityOrders.has(order.id) ? `${deadline} · ocorrência aberta` : deadline,
      message,
      link: whatsappLink(seller?.whatsapp || seller?.phone, message),
      sellerName: seller?.name ?? order.seller_name,
    };
  });

  const lowStock = ((stockResult.data ?? []) as StockRow[]).filter(
    (item) => stockTone(item.current_qty, item.min_qty, item.ideal_qty) !== "verde",
  );

  const last14Start = zonedStart(addDays(todayYmd, -13));
  const bars = dailySeries(normalized, last14Start, day.end, dailyGoal).map((item) => ({ day: item.day.slice(8), produced: item.produced }));
  const barMax = Math.max(1, dailyGoal ?? 0, ...bars.map((bar) => bar.produced));

  const periodHref = (key: Period) => {
    const params = new URLSearchParams();
    params.set("period", key);
    if (lab) params.set("laboratory", lab);
    if (key === "periodo") {
      params.set("from", filters.from ?? month.startYmd);
      params.set("to", filters.to ?? zonedYmd(new Date(month.end.getTime() - 1)));
    }
    return `/dashboard?${params.toString()}`;
  };
  const rangeLabel = `${formatDate(periodStart)} – ${formatDate(new Date(periodEnd.getTime() - 1))}`;
  const todayPct = goalPercent(doneToday, dailyGoal);

  return (
    <div className="lg-dashboard flex flex-col gap-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1>Visão geral</h1>
        <span className="text-sm text-[var(--muted)]">{open.length} serviços em aberto</span>
      </header>
      <StageTiles tiles={tiles} />

        <Panel className="overflow-hidden">
          <div id="radar" className="scroll-mt-20" />
          <PanelHeader title="Radar de prazos">
            <span>{radar.length > attention.length ? `${attention.length} mais urgentes de ${radar.length}` : `${radar.length} OS`}</span>
          </PanelHeader>
          {attention.length === 0 ? (
            <p className="px-5 py-6 text-sm text-[var(--muted)]">Nada atrasado, em risco ou vencendo hoje. Tudo no prazo.</p>
          ) : (
            attention.map((order) => (
              <div key={order.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--line)] px-5 py-3.5 last:border-b-0 hover:bg-[var(--background)]">
                <Link href={`/laboratorio/${order.id}`} className="flex min-w-0 flex-col gap-1.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-medium text-[var(--link)]">{visibleOrderNumber(order)}</span>
                    <span className="truncate text-[13px] font-semibold">{order.client_name}</span>
                    {order.forecast.risk === "atrasada" ? null : <RiskChip risk={order.forecast.risk} />}
                  </span>
                  <span className={`text-xs font-medium ${order.forecast.risk === "atrasada" || order.forecast.risk === "risco" ? "text-[var(--danger)]" : "text-[var(--warning)]"}`}>
                    {order.reason}
                  </span>
                  <span className="truncate text-xs text-[var(--muted)]">
                    {traveling(order) ? "Lente em percurso" : STATUS_LABEL[order.status]} · {order.laboratory_name || "Sem laboratório"} · {order.sellerName || "Sem vendedora"}
                  </span>
                  {order.status === "aguardando_lentes" ? <LensProgressBar position={positions.get(order.id)} /> : null}
                </Link>
                {order.sellerName ? <NotifySeller message={order.message} link={order.link} sellerName={order.sellerName} compact /> : <StatusBadge status={order.status} />}
              </div>
            ))
          )}
          <ClientFollowupNotice/>
          {lowStock.length > 0 ? (
            <Link href="/estoque" className="flex items-center justify-between border-t border-[var(--line)] bg-[var(--warning-soft)]/50 px-5 py-3 text-[13px] hover:bg-[var(--warning-soft)]">
              <span className="font-semibold text-[var(--warning)]">{lowStock.length} lente(s) com estoque baixo ou zerado</span>
              <span className="font-medium text-[var(--link)]">Ver estoque</span>
            </Link>
          ) : null}
        </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader title="Montagens concluídas">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular hidden sm:inline">{rangeLabel}</span>
            <nav aria-label="Período da produção" className="flex gap-0.5 rounded-[var(--radius-control)] bg-[var(--surface-secondary)] p-[3px]">
              {PERIODS.map((item) => (
                <Link key={item.key} href={periodHref(item.key)} scroll={false} aria-current={item.key === period ? "page" : undefined} className={`flex h-11 items-center rounded-[9px] px-3 text-[13px] font-semibold md:h-[30px] ${item.key === period ? "bg-[var(--surface)] text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}>{item.label}</Link>
              ))}
            </nav>
          </div>
        </PanelHeader>
        {period === "periodo" || catalogs.laboratories.length > 1 ? (
          <details className="border-b border-[var(--line)] px-5" open={period === "periodo" || Boolean(lab)}>
            <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-[var(--link)]">{period === "periodo" ? "Escolher datas e laboratório" : "Ver só um laboratório"}</summary>
            <form method="get" className="flex flex-wrap items-center gap-2.5 pb-3">
              <input type="hidden" name="period" value={period} />
              {period === "periodo" ? (
                <>
                  <input type="date" name="from" defaultValue={filters.from ?? month.startYmd} aria-label="Período inicial" className="h-11 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3 text-base outline-none focus:border-[var(--focus)] md:h-9 md:text-sm" />
                  <input type="date" name="to" defaultValue={filters.to ?? zonedYmd(new Date(month.end.getTime() - 1))} aria-label="Período final" className="h-11 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3 text-base outline-none focus:border-[var(--focus)] md:h-9 md:text-sm" />
                </>
              ) : null}
              {catalogs.laboratories.length > 1 ? (
                <Select name="laboratory" aria-label="Laboratório" defaultValue={filters.laboratory ?? ""} className="w-auto min-w-52">
                  <option value="">Todos os laboratórios</option>
                  {catalogs.laboratories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </Select>
              ) : null}
              <Button type="submit" variant="secondary">Aplicar</Button>
              <span className="text-xs text-[var(--muted)]">O laboratório escolhido vale para a tela toda.</span>
            </form>
          </details>
        ) : null}
        <div className="grid grid-cols-1 gap-px bg-[var(--bg-e2ddd5)] sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Concluídas hoje" value={doneToday} suffix={dailyGoal ? `/ meta ${dailyGoal}` : undefined}>
            {todayPct != null ? (
              <>
                <div className="h-1.5 overflow-hidden rounded-[3px] bg-[var(--surface-secondary)]">
                  <div className="h-full bg-[var(--accent)]" style={{ width: `${Math.min(100, todayPct * 100)}%` }} />
                </div>
                <span className="text-xs text-[var(--muted)]">{formatPercent(todayPct)} da meta diária</span>
              </>
            ) : (
              <GoalHint />
            )}
          </Stat>
          <Stat label="Na semana" value={doneWeek} suffix={weeklyGoal ? `/ meta ${weeklyGoal}` : undefined}>
            {weeklyGoal ? <span className="text-xs text-[var(--muted)]">{formatPercent(goalPercent(doneWeek, weeklyGoal))} da meta semanal</span> : <GoalHint scope="semanal" />}
          </Stat>
          <Stat label="No mês" value={doneMonth} suffix={monthlyGoal ? `/ meta ${monthlyGoal}` : undefined}>
            {monthlyGoal ? <span className="text-xs text-[var(--muted)]">{formatPercent(goalPercent(doneMonth, monthlyGoal))} da meta mensal</span> : <GoalHint scope="mensal" />}
          </Stat>
          <Stat
            label="Projeção do período"
            value={projection.projected == null ? "—" : formatNumber(projection.projected, 1)}
            suffix={projection.projected == null ? undefined : "montagens"}
          >
            <span className="text-pretty text-xs text-[var(--muted)]">
              {projection.dailyAverage == null
                ? projection.note
                : `Média diária ${formatNumber(projection.dailyAverage, 1)} · ${projection.remainingWorkingDays} dias de funcionamento restantes. Estimativa, não garantia.`}
            </span>
          </Stat>
        </div>
        <details className="border-t border-[var(--line)] px-5 pb-3 pt-2.5">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--link)]">Ver gráfico dos últimos 14 dias</summary>
          <div className="pt-3">
          <div className="mb-2 flex justify-between text-xs text-[var(--muted)]">
            <span>Montagens concluídas por dia · últimos 14 dias</span>
            {dailyGoal ? (
              <span className="flex items-center gap-1.5">
                <span className="w-3.5 border-t border-dashed border-[var(--focus)]" />
                Meta diária {dailyGoal}
              </span>
            ) : null}
          </div>
          <div className="relative grid h-[120px] grid-cols-[repeat(14,minmax(0,1fr))] items-end gap-2 border-b border-[var(--line)]">
            {dailyGoal ? (
              <div className="absolute inset-x-0 border-t border-dashed border-[var(--focus)] opacity-60" style={{ bottom: `${(dailyGoal / barMax) * 100}%` }} />
            ) : null}
            {bars.map((bar, index) => (
              <div
                key={bar.day + index}
                title={`${bar.produced} montagem(ns)`}
                className="lg-production-bar min-h-[2px] rounded-t-[3px]"
                style={{ height: `${(bar.produced / barMax) * 100}%`, background: "var(--accent)" }}
              />
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-2">
            {bars.map((bar, index) => (
              <span key={bar.day + index} className="text-center font-mono text-[10px] text-[var(--muted)]">{bar.day}</span>
            ))}
          </div>
          </div>
        </details>
      </Panel>

    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  children,
}: {
  label: string;
  value: string | number;
  suffix?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 bg-[var(--surface)] px-4 py-3">
      <span className="text-[13px] font-medium text-[var(--muted)]">{label}</span>
      <div className="flex items-baseline gap-1.5">
        <span className="tabular text-[24px] font-bold leading-none tracking-[-0.02em]">{value}</span>
        {suffix ? <span className="text-sm text-[var(--muted)]">{suffix}</span> : null}
      </div>
      {children}
    </div>
  );
}

function GoalHint({ scope = "diária" }: { scope?: string }) {
  return (
    <span className="text-xs text-[var(--muted)]">
      Meta {scope} não definida ·{" "}
      <Link href="/configuracoes" className="text-[var(--link)] hover:underline">Definir</Link>
    </span>
  );
}
