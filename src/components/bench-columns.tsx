"use client";

// Bancada "Por coluna": etapas no topo, serviços à esquerda e o serviço escolhido à direita.
// Em espaço estreito (celular ou OS aberta ao lado) o serviço abre embaixo da linha tocada.
import { Check, ChevronDown, Play, Search, Undo2, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Feedback } from "@/components/ui";
import { assistanceKindLabel } from "@/lib/domain/acompanhamento";
import { benchDeadlineSignal, nextBenchAction, type BENCH_LANES, type BenchFocus, type BenchOrder, type BenchSort } from "@/lib/domain/bench";
import { STATUS_LABEL, STEP_LABEL, operationalStatus, type AppRole, type OrderStatus } from "@/lib/domain/constants";
import { orderAtDoctor } from "@/lib/domain/forecast";
import { FRAME_LABEL } from "@/lib/domain/operations";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { can } from "@/lib/domain/permissions";
import { allowedTargets } from "@/lib/domain/status";
import { dueDeltaLabel } from "@/lib/domain/urgency";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { advanceStep, changeOrderStatus } from "@/server/actions";
import { OrderReminder } from "./acompanhamento";
import { HistoryQuickHint } from "./history-quick-hint";
import { MedicalReturnChip } from "./medical-return-chip";
import { awaitingDoctor, DoctorReturnButton, OrderActionsButton, useOrderMenu } from "./order-context-menu";
import { ExpressCountdown } from "./order-operations";
import { StageIcon, stageStyle } from "./production-visuals";

type LaneStatus = BenchOrder["status"];
type Lane = (typeof BENCH_LANES)[number];

const FOCUS_OPTIONS: [BenchFocus, string][] = [["all", "Todas"], ["risk", "Em risco"], ["mine", "Minhas"], ["unassigned", "Sem responsável"], ["critical", "Críticas"]];
const SHORT_SORT: Record<BenchSort, string> = { risk: "Mais urgente primeiro", deadline: "Prazo mais próximo", oldest: "Mais antigas primeiro" };
/** Outras mudanças de etapa que o sistema já aceita, com o nome do que a pessoa está fazendo. */
const MOVE_LABEL: Partial<Record<OrderStatus, string>> = { em_conferencia: "Enviar ao médico", pronto: "Marcar como pronta", aguardando_lentes: "Voltar para lentes", em_montagem: "Voltar para montagem" };

/** "15 min", "3 h", "2 d" desde que a OS entrou na coluna atual. */
export function stageAge(since: string | null | undefined, now: Date) {
  if (!since) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / 60000));
  if (!Number.isFinite(minutes)) return null;
  const label = minutes < 60 ? `${minutes} min` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`;
  const tone = minutes >= 48 * 60 ? "late" : minutes >= 24 * 60 ? "warn" : "ok";
  return { label, tone, title: `Nesta coluna desde ${formatDateTime(since)}` };
}

function menuOrder(order: BenchOrder) {
  return { id: order.id, number: visibleOrderNumber(order), status: order.status, clientName: order.clientName, detailsHref: `/montagem?os=${order.id}`, medicalRequired: order.medical_review_required, medicalApproved: order.medical_review_approved_at, updatedAt: order.updated_at };
}

/** Prazo em poucas palavras, com a cor da urgência. */
function dueInfo(order: BenchOrder, now: Date) {
  const { level, label } = benchDeadlineSignal(order, now);
  const tone = level === "late" || level === "critical" ? "late" : level === "soon" || level === "attention" ? "soon" : level === "none" ? "none" : "ok";
  const counting = Boolean(order.dueAt) && order.status !== "pronto" && !orderAtDoctor(order) && level !== "none";
  return { tone, label, short: counting ? dueDeltaLabel(order.dueAt, now, order.status) : label } as const;
}

function DueChip({ order, now }: { order: BenchOrder; now: Date }) {
  const due = dueInfo(order, now);
  return <span title={due.label} className={cn("max-w-44 shrink-0 rounded-2xl px-2.5 py-1 text-center text-xs font-bold leading-tight", due.tone === "late" ? "bg-[var(--danger-soft)] text-[var(--danger)]" : due.tone === "soon" ? "bg-[var(--warning-soft)] text-[var(--warning)]" : due.tone === "none" ? "bg-[var(--surface-secondary)] text-[var(--muted)]" : "bg-[var(--ok-soft)] text-[var(--ok)]")}>{due.short}</span>;
}

export function BenchColumns({ lanes, orders, visible, lane, onLane, query, onQuery, sort, onSort, focus, onFocus, simple, role, now, boardPending }: {
  lanes: Lane[]; orders: BenchOrder[]; visible: BenchOrder[]; lane: LaneStatus; onLane: (status: LaneStatus) => void;
  query: string; onQuery: (value: string) => void; sort: BenchSort; onSort: (value: BenchSort) => void; focus: BenchFocus; onFocus: (value: BenchFocus) => void;
  simple: boolean; role: AppRole; now: Date; boardPending: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const selected = lanes.find((item) => item.status === lane) ?? lanes[0];
  const inLane = (status: LaneStatus) => (order: BenchOrder) => operationalStatus(order.status) === status;
  const rows = visible.filter(inLane(selected.status));
  const current = rows.find((order) => order.id === picked) ?? rows[0];
  const detail = (order: BenchOrder) => <BenchDetail key={order.id} order={order} role={role} now={now} boardPending={boardPending} onStart={() => { setPicked(order.id); onLane("em_montagem"); }} />;

  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      <nav className="bc-lanes grid-cols-2 @3xl:grid-cols-4" aria-label="Etapas da bancada">
        {lanes.map((item) => {
          const count = visible.filter(inLane(item.status)).length;
          const late = visible.filter((order) => inLane(item.status)(order) && benchDeadlineSignal(order, now).level === "late").length;
          return (
            <button key={item.status} type="button" title={item.hint} aria-pressed={item.status === selected.status} onClick={() => { setOpen(false); onLane(item.status); }} className="bc-lane" style={stageStyle(item.status)}>
              <StageIcon status={item.status} size={42} />
              <span className="min-w-0 flex-1 basis-16 text-left"><b className="tabular block text-[22px] leading-tight">{count}</b><span className="block text-[13px] font-semibold leading-tight">{item.title}</span></span>
              {late ? <span className="ml-auto shrink-0 rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-xs font-bold text-[var(--danger)]">{late} em atraso</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 flex-1 basis-64 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] pl-4 pr-2 text-[var(--muted)]">
          <Search size={16} aria-hidden /><span className="sr-only">Buscar na bancada</span>
          <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Bipe ou busque OS, cliente, vendedora" className="bc-input h-10 w-full min-w-0 bg-transparent text-sm text-[var(--ink)]" />
          {query ? <button type="button" aria-label="Limpar busca" onClick={() => onQuery("")} className="bk-icon-btn is-small"><X size={14} /></button> : null}
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtros rápidos">
          {FOCUS_OPTIONS.filter(([value]) => !simple || ["all", "risk", "mine"].includes(value)).map(([value, label]) => <button key={value} type="button" aria-pressed={focus === value} onClick={() => onFocus(value)} className={cn("min-h-11 rounded-full border px-4 text-sm font-semibold", focus === value ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "border-[var(--line)] bg-[var(--surface)]")}>{label}</button>)}
        </div>
        {!simple ? <select aria-label="Ordenar" value={sort} onChange={(event) => onSort(event.target.value as BenchSort)} className="min-h-11 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-semibold">{(Object.keys(SHORT_SORT) as BenchSort[]).map((value) => <option key={value} value={value}>{SHORT_SORT[value]}</option>)}</select> : null}
      </div>
      <HistoryQuickHint query={query} />

      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <section aria-label={`Serviços em ${selected.title}`} className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
          <header className="flex items-center justify-between gap-3 px-4 py-3.5">
            <h2 className="text-[17px] font-semibold">{selected.title}</h2>
            <span role="status" className="text-right text-xs text-[var(--muted)]">{boardPending ? "Salvando…" : `${rows.length} OS · ${SHORT_SORT[simple ? "risk" : sort].toLowerCase()}`}</span>
          </header>
          {rows.length ? (
            <ul className="@4xl:max-h-[68vh] @4xl:overflow-y-auto">
              {rows.map((order) => <BenchRow key={order.id} order={order} role={role} now={now} current={order.id === current?.id} open={open && picked === order.id} onPick={() => { setOpen(!(open && picked === order.id)); setPicked(order.id); }}>{detail(order)}</BenchRow>)}
            </ul>
          ) : <p className="border-t border-[var(--line)] px-4 py-10 text-center text-sm text-[var(--muted)]">{orders.some(inLane(selected.status)) ? "Nenhuma OS nesta etapa com esse filtro." : "Nenhuma OS nesta etapa."}</p>}
        </section>
        {current ? <section aria-label="Serviço escolhido" className="sticky top-20 hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-6 @4xl:block">{detail(current)}</section> : null}
      </div>
    </div>
  );
}

function BenchRow({ order, role, now, current, open, onPick, children }: { order: BenchOrder; role: AppRole; now: Date; current: boolean; open: boolean; onPick: () => void; children: ReactNode }) {
  const quick = useOrderMenu(menuOrder(order), role);
  return (
    <li data-os-id={order.id} className="border-t border-[var(--line)]">
      <button type="button" aria-pressed={current} aria-expanded={open} onClick={onPick} {...quick.handlers} className={cn("flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[var(--background)]", current && "@4xl:bg-[var(--accent-soft)] @4xl:hover:bg-[var(--accent-soft)]")}>
        <span className="min-w-0 flex-1">
          <b className="block break-words text-[15px] font-semibold leading-snug">{order.clientName}</b>
          <span className="block text-[13px] text-[var(--muted)]">OS {visibleOrderNumber(order)}{order.sellerName ? ` · ${order.sellerName}` : ""}</span>
          {order.urgent || order.express_minutes || (order.openOccurrences ?? 0) > 0 || order.followup_note?.trim() ? <span className="mt-0.5 block text-xs font-semibold text-[var(--warning)]">{[order.urgent && "Urgente", order.express_minutes && `Expressa ${order.express_minutes} min`, (order.openOccurrences ?? 0) > 0 && "Com ocorrência", order.followup_note?.trim() && "Tem combinado"].filter(Boolean).join(" · ")}</span> : null}
        </span>
        <DueChip order={order} now={now} />
        <ChevronDown size={17} aria-hidden className={cn("shrink-0 text-[var(--muted)] @4xl:-rotate-90", open && "rotate-180 @4xl:-rotate-90")} />
      </button>
      {open ? <div className="px-4 pb-5 pt-1 @4xl:hidden">{children}</div> : null}
      {quick.element}
    </li>
  );
}

const secondary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] whitespace-nowrap px-3.5 !text-sm !font-semibold hover:bg-[var(--background)] disabled:opacity-60";

function BenchDetail({ order, role, now, boardPending, onStart }: { order: BenchOrder; role: AppRole; now: Date; boardPending: boolean; onStart: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const number = visibleOrderNumber(order);
  const action = nextBenchAction(order, role);
  const running = order.steps.find((step) => step.status === "em_andamento");
  const age = stageAge(order.stageSince, now);
  const waiting = awaitingDoctor({ status: order.status, medicalRequired: order.medical_review_required, medicalApproved: order.medical_review_approved_at });
  const busy = pending || boardPending;
  const targets = allowedTargets(order.status, role);
  const blocked = order.openOccurrences !== 0 && order.status !== "aguardando_montagem";
  const moves = targets.filter((to) => MOVE_LABEL[to] && !(action.kind === "status" && action.to === to) && !(to === "pronto" && (waiting || blocked)));

  /** Chama a mesma ação do servidor usada no Kanban e atualiza a bancada. */
  function send(call: () => Promise<{ ok: boolean; message?: string }>, success: string, done?: () => void) {
    if (busy) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await call();
        if (!result.ok) { setError(result.message ?? "Não foi possível registrar."); return; }
        toast.success(success);
        done?.();
        router.refresh();
      } catch { setError("Não foi possível registrar. Confira a conexão e tente novamente."); }
    });
  }

  function run() {
    if (action.kind === "status") send(() => changeOrderStatus(order.id, action.to, action.note), `OS ${number}: ${STATUS_LABEL[action.to]}`, action.to === "em_montagem" ? onStart : undefined);
    else if (action.kind === "step") {
      const data = new FormData();
      data.set("orderId", order.id);
      data.set("stepKey", action.step);
      data.set("action", action.action);
      send(() => advanceStep(data), "Etapa registrada com sucesso.");
    }
  }

  const facts: [string, ReactNode][] = [
    ["Prazo do cliente", order.dueAt ? formatDateTime(order.dueAt) : "Sem prazo"],
    ["Tempo nesta etapa", age ? <span title={age.title}>{age.label}</span> : "Não informado"],
    ["Lente e serviço", order.serviceDescription || "Não informado"],
    ["Laboratório", order.laboratoryName || "Não informado"],
    ["Armação", FRAME_LABEL[order.frame_state ?? "unknown"]],
    running ? ["Etapa em execução", `${STEP_LABEL[running.key]}${running.assignee ? ` com ${running.assignee.split(" ")[0]}` : ""}`] : ["Loja", order.storeName || "Não informada"],
  ];

  return (
    <div className="bc-detail flex flex-col gap-4">
      <div className="hidden items-start justify-between gap-3 @4xl:flex">
        <div className="min-w-0">
          <h2 className="break-words text-2xl font-semibold leading-tight tracking-tight">{order.clientName}</h2>
          <p className="mt-0.5 text-[15px] text-[var(--muted)]">OS {number}{order.sellerName ? ` · vendedora ${order.sellerName}` : ""}</p>
        </div>
        <DueChip order={order} now={now} />
      </div>
      {order.medical_review_required || order.medical_review_approved_at || order.assistance_kind || (order.openOccurrences ?? 0) > 0 ? (
        <p className="flex flex-wrap gap-1.5">
          <MedicalReturnChip order={order} />
          {order.medical_review_required ? <span className="bk-tag" data-tone="warn">Conferência médica</span> : null}
          {order.assistance_kind ? <span className="bk-tag" data-tone="info">Assistência · {assistanceKindLabel(order.assistance_kind)}</span> : null}
          {(order.openOccurrences ?? 0) > 0 ? <Link href={`/montagem?os=${order.id}`} scroll={false} className="bk-tag" data-tone="late">{order.openOccurrences === 1 ? "1 ocorrência aberta" : `${order.openOccurrences} ocorrências abertas`} · ver</Link> : null}
        </p>
      ) : null}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3.5 border-y border-[var(--line)] py-4 @5xl:grid-cols-3">
        {facts.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-[13px] text-[var(--muted)]">{label}</dt><dd className="break-words text-[15px] font-semibold leading-snug">{value}</dd></div>)}
      </dl>
      <ExpressCountdown operations={order} nowIso={now.toISOString()} />
      <OrderReminder orderId={order.id} number={number} clientName={order.clientName} reason={order.followup_reason} note={order.followup_note} editable={can(role, "orders.write")} />

      <Feedback error={error} />
      {waiting && can(role, "orders.write") ? <DoctorReturnButton className="bc-primary" order={menuOrder(order)} />
        : action.kind === "none" ? <p className="rounded-2xl bg-[var(--background)] px-4 py-3 text-center text-sm font-semibold text-[var(--muted)]">{action.label}</p>
        : <button type="button" onClick={run} disabled={busy} className="bc-primary">{action.kind === "status" && action.to === "em_montagem" || action.kind === "step" && action.action === "iniciar" ? <Play size={18} aria-hidden /> : <Check size={20} aria-hidden />}{pending ? "Registrando..." : action.label}</button>}

      {fixing ? (
        <form className="flex flex-col gap-2 rounded-2xl bg-[var(--background)] p-4" onSubmit={(event) => {
          event.preventDefault();
          const problem = String(new FormData(event.currentTarget).get("problem") ?? "").trim();
          if (problem.length < 3) { setError("Escreva qual é o problema."); return; }
          send(() => changeOrderStatus(order.id, "em_correcao", problem), `OS ${number}: ${STATUS_LABEL.em_correcao}`);
        }}>
          <label className="flex flex-col gap-1 text-sm font-semibold">Qual problema precisa de correção?
            <textarea name="problem" required minLength={3} rows={2} autoFocus className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-normal text-[var(--ink)]" />
          </label>
          <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} className={secondary}>{pending ? "Enviando..." : "Enviar para correção"}</button><button type="button" onClick={() => setFixing(false)} className={cn(secondary, "border-transparent bg-transparent")}>Cancelar</button></div>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2.5 [&>*]:grow">
        {moves.map((to) => <button key={to} type="button" disabled={busy} onClick={() => send(() => changeOrderStatus(order.id, to, "Movimentação pela bancada"), `OS ${number}: ${STATUS_LABEL[to]}`)} className={secondary}>{to === "aguardando_lentes" ? <Undo2 size={16} aria-hidden /> : null}{MOVE_LABEL[to]}</button>)}
        {targets.includes("em_correcao") && !fixing ? <button type="button" disabled={busy} onClick={() => setFixing(true)} className={secondary}><Wrench size={16} aria-hidden />Precisa de correção</button> : null}
        <Link href={`/montagem?os=${order.id}`} scroll={false} className={secondary}>Fotos e histórico</Link>
        <OrderActionsButton role={role} order={menuOrder(order)} className={secondary} />
      </div>
    </div>
  );
}
