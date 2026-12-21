import { AlertTriangle, Check, Clock3 } from "lucide-react";
import { SALE_LABEL, addSales, addTotals, boardInsights, lastDays, money, monthPace, percent, plural, properName, rhythmOf, sellerStory, type BoardSeller, type Insight } from "@/lib/domain/outreach-board";
import type { OutreachPeriodRow, OutreachSummary } from "@/server/outreach";
import { cn } from "@/lib/utils";
import { SellerEditor } from "./outreach-seller-editor";
import { OutreachSimulator } from "./outreach-simulator";
import { GoalBars, RhythmBadge, SERIES, SellerAvatar, UpliftText, YearBars } from "./outreach-visuals";

const panel = "rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5";
const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** Acompanhamento da equipe: vendas e metas, avisos, cartão de cada vendedora, ritmo e projeção. */
export function OutreachBoard({ data, periodLabel }: { data: OutreachSummary; periodLabel: string }) {
  const { settings, today } = data;
  const ideal = settings.daily_ideal;
  const periodRows = new Map(data.period.sellers.map((row) => [row.id, row]));
  // Quem já começou aparece primeiro; depois, quem vendeu mais no mês.
  const sold = (seller: BoardSeller) => Number(seller.month.otica) + Number(seller.month.joia);
  const sellers = [...data.board.sellers].sort((a, b) => Number(b.started) - Number(a.started) || sold(b) - sold(a) || a.name.localeCompare(b.name));
  const active = sellers.filter((seller) => seller.started);
  const insights = boardInsights(sellers, today, ideal);
  const totals = addTotals(sellers.map((seller) => seller.sheet));
  const missingSheet = active.filter((seller) => !seller.sheet).map((seller) => properName(seller.name));

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <TeamMonth sellers={sellers} today={today} />
        <Attention insights={insights} />
      </div>

      <Funnel rows={data.period.sellers} label={periodLabel} sellers={sellers} />

      <section>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Cada vendedora</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sellers.map((seller) => <SellerCard key={seller.id} seller={seller} row={periodRows.get(seller.id)} today={today} ideal={ideal} periodLabel={periodLabel} />)}
        </div>
      </section>

      {active.length ? <RhythmMap sellers={active} today={today} ideal={ideal} max={settings.daily_max} /> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        <section className={panel}>
          <h2 className="font-semibold tracking-tight">Compra recente é só a de {settings.recent_year}</h2>
          <p className="mb-4 mt-1 text-sm text-[var(--muted)]">
            {totals ? <><b className="text-[var(--ink)]">{plural(totals.recent_customers, "cliente comprou", "clientes compraram")}</b> em {settings.recent_year}. Quem comprou em {settings.recent_year - 1} ou antes já não conta como recente.</> : "Soma das planilhas carregadas pelas vendedoras."}
          </p>
          {totals ? <YearBars byYear={totals.by_year} recentYear={settings.recent_year} /> : null}
          {missingSheet.length ? <p className="mt-3 text-xs text-[var(--muted)]">Falta carregar a planilha de novo para entrar nesta conta: {missingSheet.join(", ")}.</p> : null}
        </section>
        <section className={panel}>
          <h2 className="mb-3 font-semibold tracking-tight">Se os clientes voltarem, quanto sobe</h2>
          <OutreachSimulator teamLabel="Todas as vendedoras" recentYear={settings.recent_year}
            items={sellers.filter((seller) => seller.sheet).map((seller) => ({ id: seller.id, name: properName(seller.name), totals: seller.sheet, reached: periodRows.get(seller.id)?.reached ?? 0, bought: periodRows.get(seller.id)?.reached_bought ?? 0, open: seller.talking + seller.coming }))} />
        </section>
      </div>
    </>
  );
}

function TeamMonth({ sellers, today }: { sellers: BoardSeller[]; today: string }) {
  const month = addSales(sellers.map((seller) => seller.month));
  const goalOf = (kind: "otica" | "joia") => sellers.reduce((sum, seller) => sum + Number(seller.goal[kind] ?? 0), 0) || null;
  const total = month.otica + month.joia;
  const pace = monthPace(today);
  return (
    <section className={panel}>
      <h2 className="text-sm font-semibold text-[var(--muted)]">Vendas da equipe pelo WhatsApp neste mês</h2>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <b className="tabular text-4xl font-semibold tracking-tight">{money(total)}</b>
        <span className="text-sm text-[var(--muted)]">{plural(month.count, "venda", "vendas")}{month.count ? ` · média de ${money(total / month.count)}` : ""}</span>
      </p>
      <div className="mt-4"><GoalBars goal={{ otica: goalOf("otica"), joia: goalOf("joia") }} month={month} today={today} /></div>
      <p className="mt-4 border-t border-[var(--line)] pt-3 text-sm"><UpliftText sales={month} /></p>
      <p className="mt-1 text-xs text-[var(--muted)]">Dia {pace.day} de {pace.length}. O traço nas barras mostra onde a meta deveria estar hoje. Entram só as vendas que as vendedoras registraram.</p>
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
          <div key={step.label} className="grid grid-cols-[92px_1fr] items-center gap-3 sm:grid-cols-[110px_1fr_190px]" title={`${step.label}: ${step.value} (${step.hint})`}>
            <span className="text-sm font-semibold">{step.label}</span>
            <span className="flex items-center gap-2">
              <i className="block h-6 rounded-r" style={{ background: "color-mix(in srgb, var(--ink) 62%, var(--surface))", width: `${Math.max(0.5, percent(step.value, Math.max(1, reached)) * 0.85)}%` }} />
              <b className="tabular text-lg leading-none">{step.value}</b>
            </span>
            <span className="col-start-2 text-xs text-[var(--muted)] sm:col-start-3">{step.hint}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-[var(--line)] pt-3 text-sm">
        <span>Vendido no período: <b>{money(sales.otica + sales.joia)}</b></span>
        {(["otica", "joia"] as const).map((kind) => <span key={kind} className="inline-flex items-center gap-1.5 text-[var(--muted)]"><i aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[kind] }} />{SALE_LABEL[kind]} {money(sales[kind])}</span>)}
      </p>
    </section>
  );
}

function SellerCard({ seller, row, today, ideal, periodLabel }: { seller: BoardSeller; row?: OutreachPeriodRow; today: string; ideal: number; periodLabel: string }) {
  const rhythm = rhythmOf(seller, today, ideal);
  const numbers = [
    { label: "Mensagens", value: row?.sent ?? 0, hint: `${row?.active_days ?? 0} dias` },
    { label: "Respostas", value: row?.reached_answered ?? 0, hint: `${percent(row?.reached_answered ?? 0, row?.reached ?? 0)}%` },
    { label: "Vão vir", value: seller.coming, hint: "agora" },
    { label: "Compraram", value: row?.reached_bought ?? 0, hint: `${percent(row?.reached_bought ?? 0, row?.reached ?? 0)}%` },
  ];
  return (
    <article className={cn(panel, "flex flex-col gap-4")}>
      <div className="flex items-center gap-3">
        <SellerAvatar name={seller.name} photo={seller.photo} size={76} sent={seller.daily[today]?.sent ?? 0} ideal={ideal} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold tracking-tight">{properName(seller.name)}</h3>
          <div className="mt-1"><RhythmBadge rhythm={rhythm} /></div>
        </div>
      </div>
      <p className="text-sm leading-relaxed">{sellerStory(seller, today, ideal)}</p>
      {seller.started ? (
        <div>
          <p className="mb-1.5 text-xs text-[var(--muted)]">{periodLabel}</p>
          <dl className="grid grid-cols-4 divide-x divide-[var(--line)] rounded-lg bg-[var(--background)] py-2.5 text-center">
            {numbers.map((item) => (
              <div key={item.label} className="flex min-w-0 flex-col px-1">
                <dt className="order-2 mt-1 truncate text-[11px] text-[var(--muted)]" title={item.label}>{item.label}</dt>
                <dd className="tabular order-1 text-lg font-semibold leading-none">{item.value}</dd>
                <dd className="order-3 text-[11px] text-[var(--muted)]">{item.hint}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      <div>
        <p className="mb-2 text-xs text-[var(--muted)]">Vendas do mês</p>
        <GoalBars goal={seller.goal} month={seller.month} today={today} />
        {seller.month.previous > 0 ? <p className="mt-2 text-xs"><UpliftText sales={seller.month} /></p> : null}
      </div>
      <div className="mt-auto"><SellerEditor id={seller.id} name={seller.name} goal={seller.goal} hasPhoto={Boolean(seller.photo)} /></div>
    </article>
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
