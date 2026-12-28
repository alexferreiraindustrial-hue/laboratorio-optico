import { AlertTriangle, Check, Clock3 } from "lucide-react";
import { SALE_LABEL, addSales, addTotals, boardInsights, lastDays, money, percent, plural, properName, rhythmOf, since, weekDays, type BoardSeller, type Goal, type Insight, type SalesSum } from "@/lib/domain/outreach-board";
import type { OutreachMessage, OutreachPeriodRow, OutreachSummary } from "@/server/outreach";
import { cn } from "@/lib/utils";
import { SellerEditor } from "./outreach-seller-editor";
import { SellerRowShell } from "./outreach-seller-row";
import { OutreachSimulator } from "./outreach-simulator";
import { GoalLine, RhythmBadge, SERIES, SellerAvatar, UpliftText, YearBars } from "./outreach-visuals";

const panel = "rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5";
const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const ddmm = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

const KINDS = ["otica", "joia"] as const;

const sold = (sum: SalesSum) => Number(sum.otica) + Number(sum.joia);
const teamGoal = (goals: Goal[], kind: "otica" | "joia") => goals.reduce((sum, goal) => sum + Number(goal[kind] ?? 0), 0) || null;

// Colunas conforme a largura do quadro (o menu lateral tira espaço): bloco no celular, duas linhas no meio, tabela no largo.
const COLUMNS = "@5xl:grid-cols-[minmax(10.5rem,1fr)_minmax(0,2.2fr)_14.5rem_7rem_7.25rem_2.75rem]";

/** Aba Semana: vendas contra a meta da semana, avisos e todas as vendedoras lado a lado. */
export function OutreachWeek({ data, messages, messagesHref, canEdit = true }: { data: OutreachSummary; messages: OutreachMessage[] | null; messagesHref: (seller: string) => string; canEdit?: boolean }) {
  const { settings, today } = data;
  const periodRows = new Map(data.period.sellers.map((row) => [row.id, row]));
  // Quem já começou aparece primeiro; depois, quem vendeu mais na semana.
  const sellers = [...data.board.sellers].sort((a, b) => Number(b.started) - Number(a.started) || sold(b.week) - sold(a.week) || a.name.localeCompare(b.name));
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <TeamWeek sellers={sellers} today={today} />
        <Attention insights={boardInsights(sellers, today, settings.daily_ideal)} />
      </div>
      <section className="@container overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
        <h2 className="px-4 pb-3 pt-4 text-lg font-semibold tracking-tight sm:px-5">Cada vendedora nesta semana <span className="block text-sm font-normal tracking-normal text-[var(--muted)]">Toque em uma vendedora para ver para quem ela mandou mensagem.</span></h2>
        <div aria-hidden className={cn("hidden gap-4 px-5 pb-2 text-xs font-semibold text-[var(--muted)] @5xl:grid", COLUMNS)}>
          <span>Vendedora</span>
          <span className="grid grid-cols-2 gap-4"><span>Ótica</span><span>Joias</span></span>
          <span>Mensagens por dia (meta {settings.daily_ideal})</span>
          <span>Clientes</span>
        </div>
        <ul>
          {sellers.map((seller) => <SellerRow key={seller.id} seller={seller} row={periodRows.get(seller.id)} today={today} ideal={settings.daily_ideal} messages={messages?.filter((item) => item.seller_id === seller.id) ?? null} messagesHref={messagesHref(seller.id)} canEdit={canEdit} />)}
        </ul>
        <p className="border-t border-[var(--line)] px-4 py-3 text-xs text-[var(--muted)] sm:px-5">O traço na barra mostra onde a meta deveria estar hoje. Entram só as vendas que as vendedoras registraram.</p>
      </section>
    </>
  );
}

/** Aba Detalhes: funil do período, compras por ano, ritmo de 28 dias, desempenho e projeção. */
export function OutreachDetails({ data, periodLabel }: { data: OutreachSummary; periodLabel: string }) {
  const { settings, today } = data;
  const periodRows = new Map(data.period.sellers.map((row) => [row.id, row]));
  const sellers = data.board.sellers;
  const active = sellers.filter((seller) => seller.started);
  const totals = addTotals(sellers.map((seller) => seller.sheet));
  const missingSheet = active.filter((seller) => !seller.sheet).map((seller) => properName(seller.name));
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Funnel rows={data.period.sellers} label={periodLabel} sellers={sellers} />
        <section className={cn(panel, "flex flex-col")}>
          <h2 className="font-semibold tracking-tight">Compras dos clientes por ano</h2>
          <p className="mb-4 mt-1 text-sm text-[var(--muted)]">
            {totals ? <>Compra recente é só a de {settings.recent_year}: <b className="text-[var(--ink)]">{plural(totals.recent_customers, "cliente comprou", "clientes compraram")}</b>.</> : "Soma das planilhas carregadas pelas vendedoras."}
          </p>
          {totals ? <div className="mt-auto"><YearBars byYear={totals.by_year} recentYear={settings.recent_year} /></div> : null}
          {missingSheet.length ? <p className="mt-3 text-xs text-[var(--muted)]">Falta carregar a planilha de novo para entrar nesta conta: {missingSheet.join(", ")}.</p> : null}
        </section>
      </div>
      {active.length ? <RhythmMap sellers={active} today={today} ideal={settings.daily_ideal} max={settings.daily_max} /> : null}
      <div className="@container"><div className="grid items-start gap-4 @5xl:grid-cols-[1.75fr_1fr]">
        <Performance rows={data.period.sellers} label={periodLabel} today={today} ideal={settings.daily_ideal} />
        <section className={panel}>
          <h2 className="mb-3 font-semibold tracking-tight">Se os clientes voltarem, quanto sobe</h2>
          <OutreachSimulator teamLabel="Todas as vendedoras" recentYear={settings.recent_year}
            items={sellers.filter((seller) => seller.sheet).map((seller) => ({ id: seller.id, name: properName(seller.name), totals: seller.sheet, reached: periodRows.get(seller.id)?.reached ?? 0, bought: periodRows.get(seller.id)?.reached_bought ?? 0, open: seller.talking + seller.coming }))} />
        </section>
      </div></div>
    </>
  );
}

/** Números de cada vendedora no período. Quem mais vendeu aparece primeiro. */
function Performance({ rows, label, today, ideal }: { rows: OutreachPeriodRow[]; label: string; today: string; ideal: number }) {
  const sorted = [...rows].sort((a, b) => b.bought - a.bought || b.answered - a.answered || b.sent - a.sent);
  const small = "block text-xs font-normal text-[var(--muted)]";
  return (
    <section className="min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
      <h2 className="px-4 pb-2 pt-4 font-semibold tracking-tight sm:px-5">Desempenho de cada vendedora <span className="font-normal text-[var(--muted)]">· {label}</span></h2>
      {sorted.length ? (
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-[640px] text-left text-sm [&_td]:px-2 [&_td]:py-2.5 [&_th]:px-2 [&_th]:py-2.5 [&_tr>*:first-child]:pl-4 sm:[&_tr>*:first-child]:pl-5">
            <thead className="text-xs text-[var(--muted)]">
              <tr>{["Vendedora", "Mensagens", "Dias na meta", "Responderam", "Vão vir", "Compraram", "Não querem"].map((title) => <th key={title} scope="col" className="whitespace-nowrap font-semibold" title={title === "Dias na meta" ? `Dias com ${ideal} mensagens ou mais` : undefined}>{title}</th>)}</tr>
            </thead>
            <tbody>
              {sorted.map((row) => {
                const idle = since(row.last_sent_at, today);
                return (
                  <tr key={row.id} className="border-t border-[var(--line)] align-top">
                    <th scope="row" className="font-semibold">{properName(row.name)}<span className={small}>mensagem <span className={/há ([3-9]|\d\d)/.test(idle) || idle === "nunca" ? "font-semibold text-[var(--danger)]" : ""}>{idle}</span>{row.sheet_at ? ` · planilha ${since(row.sheet_at, today)}` : ""}</span></th>
                    <td className="font-semibold">{row.sent}{row.active_days ? <span className={small}>{(row.sent / row.active_days).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por dia</span> : null}</td>
                    <td>{row.goal_days}<span className={small}>de {plural(row.active_days, "dia", "dias")}</span></td>
                    <td>{row.answered}<span className={small}>{percent(row.answered, row.reached)}% de {row.reached}</span></td>
                    <td>{row.coming}</td>
                    <td className="font-semibold text-[var(--ok)]">{row.bought}<span className={small}>{percent(row.bought, row.reached)}% de {row.reached}</span></td>
                    <td>{row.optout}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="px-5 pb-5 text-sm text-[var(--muted)]">Ninguém mandou mensagem neste período.</p>}
    </section>
  );
}

function TeamWeek({ sellers, today }: { sellers: BoardSeller[]; today: string }) {
  const week = addSales(sellers.map((seller) => seller.week));
  const last = addSales(sellers.map((seller) => seller.last_week));
  const goals = sellers.map((seller) => seller.goal);
  const days = weekDays(today);
  return (
    <section className={cn(panel, "grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] sm:gap-8")}>
      <div>
        <h2 className="text-sm font-medium text-[var(--muted)]">Vendas da equipe pelo WhatsApp, de {ddmm(days[0])} a {ddmm(days[6])}</h2>
        <p className="tabular mt-1 text-4xl font-semibold tracking-tight">{money(sold(week))}</p>
        <p className="mt-1 text-sm text-[var(--muted)]">{plural(week.count, "venda", "vendas")} · semana passada {money(sold(last))}</p>
      </div>
      <div className="flex flex-col gap-4">
        {KINDS.map((kind) => <GoalLine key={kind} kind={kind} sold={week[kind]} goal={teamGoal(goals, kind)} today={today} labeled detailed />)}
      </div>
    </section>
  );
}

const TONE: Record<Insight["tone"], { className: string; Icon: typeof Check }> = {
  danger: { className: "bg-[var(--danger-soft)] text-[var(--danger)]", Icon: AlertTriangle },
  warning: { className: "bg-[var(--warning-soft)] text-[var(--warning)]", Icon: Clock3 },
  ok: { className: "bg-[var(--ok-soft)] text-[var(--ok)]", Icon: Check },
};

function Attention({ insights }: { insights: Insight[] }) {
  return (
    <section className={cn(panel, "flex flex-col")}>
      <h2 className="font-semibold tracking-tight">O que olhar agora</h2>
      {insights.length ? (
        <ul className="mt-3 flex max-h-72 flex-col gap-2.5 overflow-y-auto">
          {insights.map((item, index) => {
            const { className, Icon } = TONE[item.tone];
            return (
              <li key={index} className="flex items-start gap-2.5 text-sm">
                <span aria-hidden className={cn("mt-px inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full", className)}><Icon size={13} strokeWidth={2.5} /></span>
                <span><b>{item.seller}</b> {item.text}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-3 text-sm text-[var(--muted)]">Nada pendente. A equipe está no ritmo.</p>}
    </section>
  );
}

function Funnel({ rows, label, sellers }: { rows: OutreachPeriodRow[]; label: string; sellers: BoardSeller[] }) {
  const sum = (key: "reached" | "reached_answered" | "reached_bought") => rows.reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const reached = sum("reached");
  const steps = [
    { label: "Avisados", value: reached, hint: `${plural(rows.reduce((total, row) => total + Number(row.sent), 0), "mensagem enviada", "mensagens enviadas")}` },
    { label: "Responderam", value: sum("reached_answered"), hint: `${percent(sum("reached_answered"), reached)}% dos avisados` },
    { label: "Compraram", value: sum("reached_bought"), hint: `${percent(sum("reached_bought"), reached)}% dos avisados` },
  ];
  const sales = addSales(sellers.map((seller) => seller.period));
  return (
    <section className={panel}>
      <h2 className="font-semibold tracking-tight">Da mensagem até a venda <span className="font-normal text-[var(--muted)]">· {label}</span></h2>
      <div className="mt-4 flex flex-col gap-3">
        {steps.map((step) => (
          <div key={step.label}>
            <p className="flex justify-between gap-2 text-sm"><span className="font-semibold">{step.label}</span><span className="text-[var(--muted)]">{step.hint}</span></p>
            <p className="mt-1 flex items-center gap-2.5">
              <i aria-hidden className="block h-6 rounded-r-md" style={{ background: "color-mix(in srgb, var(--ink) 62%, var(--surface))", width: `${Math.max(0.5, percent(step.value, Math.max(1, reached)) * 0.85)}%` }} />
              <b className="tabular text-lg leading-none">{step.value}</b>
            </p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm"><UpliftText sales={sales} /></p>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[var(--line)] pt-3 text-sm">
        <span>Vendido no período: <b>{money(sales.otica + sales.joia)}</b></span>
        {(["otica", "joia"] as const).map((kind) => <span key={kind} className="inline-flex items-center gap-1.5 text-[var(--muted)]"><i aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[kind] }} />{SALE_LABEL[kind]} {money(sales[kind])}</span>)}
      </p>
    </section>
  );
}

function SellerRow({ seller, row, today, ideal, messages, messagesHref, canEdit }: { seller: BoardSeller; row?: OutreachPeriodRow; today: string; ideal: number; messages: OutreachMessage[] | null; messagesHref: string; canEdit: boolean }) {
  const name = properName(seller.name);
  const lastGoal = Number(seller.last_goal.otica ?? 0) + Number(seller.last_goal.joia ?? 0);
  const results = [
    [row?.reached_answered ?? 0, "respondeu", "responderam"],
    [seller.coming, "vai vir", "vão vir"],
    [row?.reached_bought ?? 0, "comprou", "compraram"],
  ] as const;
  return (
    <SellerRowShell name={name} started={seller.started} sent={Number(row?.sent ?? 0)} messages={messages} allHref={messagesHref} today={today}
      className={cn("grid grid-cols-2 items-center gap-x-4 gap-y-3 border-t border-[var(--line)] px-4 py-4 sm:px-5 @2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7.25rem_2.75rem] @5xl:py-3", COLUMNS)}
      editor={canEdit ? <SellerEditor id={seller.id} name={name} goal={seller.goal} hasPhoto={Boolean(seller.photo)} /> : null}
      head={<>
        <SellerAvatar name={seller.name} photo={seller.photo} size={56} sent={seller.daily[today]?.sent ?? 0} ideal={ideal} />
        <div className="min-w-0">
          <h3 className="break-words font-semibold leading-tight">{name}</h3>
          <div className="mt-1"><RhythmBadge rhythm={rhythmOf(seller, today, ideal)} /></div>
        </div>
      </>}>
      <div className="col-span-2 min-w-0 @2xl:col-span-3 @5xl:col-span-1">
        <div className="grid grid-cols-2 gap-x-4">
          {KINDS.map((kind) => <GoalLine key={kind} kind={kind} sold={seller.week[kind]} goal={seller.goal[kind]} today={today} labeled="celular" />)}
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">Semana passada {money(sold(seller.last_week))}{lastGoal ? ` (${percent(sold(seller.last_week), lastGoal)}%)` : ""} · mês {money(sold(seller.month))}</p>
      </div>
      {seller.started ? (
        <>
          <div className="col-span-2 @2xl:col-span-1"><WeekStrip seller={seller} today={today} ideal={ideal} /></div>
          <ul className="tabular col-span-2 flex flex-wrap gap-x-4 text-sm leading-snug @2xl:col-span-1 @5xl:block @5xl:text-[13px]">
            {results.map(([value, one, many]) => <li key={one}><b>{value}</b> {value === 1 ? one : many}</li>)}
          </ul>
        </>
      ) : <p className="col-span-2 text-sm text-[var(--muted)] @2xl:col-span-3">Ainda não carregou a planilha nem mandou mensagem.</p>}
    </SellerRowShell>
  );
}

/** Mensagens de cada dia da semana. Verde: meta do dia batida. Vermelho: dia útil que passou sem mensagem. */
function WeekStrip({ seller, today, ideal }: { seller: BoardSeller; today: string; ideal: number }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-[var(--muted)] @5xl:hidden">Mensagens por dia (meta {ideal})</p>
      <ol className="grid grid-cols-7 gap-[3px] text-center">
        {weekDays(today).map((day, index) => {
          const sent = Number(seller.daily[day]?.sent ?? 0);
          const missed = !sent && day < today && index < 6;
          return (
            <li key={day} title={`${ddmm(day)}: ${plural(sent, "mensagem", "mensagens")}`} className={cn("rounded-lg py-1", sent >= ideal ? "bg-[var(--ok-soft)] text-[var(--ok)]" : sent ? "bg-[var(--warning-soft)] text-[var(--warning)]" : missed ? "bg-[var(--danger-soft)] text-[var(--danger)]" : "bg-[var(--background)] text-[var(--muted)]", day === today && "ring-2 ring-inset ring-[var(--ink)]")}>
              <span className="block text-[11px] font-medium leading-tight">{["seg", "ter", "qua", "qui", "sex", "sáb", "dom"][index]}</span>
              <b className="tabular block text-sm leading-tight">{day > today ? "–" : sent}</b>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Mensagens de cada vendedora nos últimos 28 dias. Mais escuro, mais mensagens. */
function RhythmMap({ sellers, today, ideal, max }: { sellers: BoardSeller[]; today: string; ideal: number; max: number }) {
  const days = lastDays(today, 28);
  const dayTotal = (day: string) => sellers.reduce((sum, seller) => sum + Number(seller.daily[day]?.sent ?? 0), 0);
  const level = (sent: number) => Math.round(18 + Math.min(1, sent / max) * 82);
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold tracking-tight">Ritmo dos últimos 28 dias</h2>
        <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
          menos {[1, Math.round(ideal / 2), ideal, max].map((value, index) => <i key={index} aria-hidden className="h-3 w-3 rounded-sm" style={{ background: `color-mix(in srgb, var(--ok) ${level(value)}%, var(--surface))` }} />)} mais mensagens · contorno: meta de {ideal} batida
        </p>
      </div>
      <div className="mt-4 overflow-x-auto pb-1">
        <table className="w-full min-w-[820px] table-fixed border-separate border-spacing-0.5 text-center text-[11px]">
          <colgroup><col className="w-28" />{days.map((day) => <col key={day} />)}</colgroup>
          <thead className="text-[10px] text-[var(--muted)]">
            <tr><th className="sticky left-0 bg-[var(--surface)]" />{days.map((day) => <th key={day} className={cn("font-medium leading-tight", day === today && "font-bold text-[var(--ink)]")}>{WEEK[weekday(day)]}<br />{day.slice(8)}</th>)}</tr>
          </thead>
          <tbody>
            {sellers.map((seller) => (
              <tr key={seller.id}>
                <th scope="row" className="sticky left-0 z-[1] truncate bg-[var(--surface)] pr-2 text-left text-sm font-semibold">{properName(seller.name)}</th>
                {days.map((day) => {
                  const cell = seller.daily[day] ?? { sent: 0, answered: 0 };
                  const strength = level(cell.sent);
                  return (
                    <td key={day} title={`${seller.name}, ${day.slice(8)}/${day.slice(5, 7)}: ${plural(cell.sent, "mensagem", "mensagens")}, ${plural(cell.answered, "resposta", "respostas")}`}
                      className={cn("tabular h-8 rounded font-semibold", cell.sent >= ideal && "outline outline-2 -outline-offset-2 outline-[var(--ink)]")}
                      style={{ background: cell.sent ? `color-mix(in srgb, var(--ok) ${strength}%, var(--surface))` : weekday(day) === 0 ? "transparent" : "var(--surface-secondary)", color: strength > 55 ? "var(--surface)" : "var(--ink)" }}>
                      {cell.sent || ""}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="text-[var(--muted)]">
              <th scope="row" className="sticky left-0 bg-[var(--surface)] pt-1 text-left text-xs font-medium">Equipe</th>
              {days.map((day) => <td key={day} className="tabular pt-1">{dayTotal(day) || ""}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-[var(--muted)]">{plural(lastDays(today, 7).filter((day) => dayTotal(day) > 0).length, "dia", "dias")} com mensagem nos últimos 7. Domingo não conta como dia parado.</p>
    </section>
  );
}
