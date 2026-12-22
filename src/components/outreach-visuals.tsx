import { SALE_LABEL, goalText, initials, money,  percent, type Goal, type Rhythm, type SaleKind, type SalesSum, type YearSum, weekPace } from "@/lib/domain/outreach-board";
import { cn } from "@/lib/utils";

// Peças visuais do acompanhamento, usadas na tela da vendedora e na da gestão.

export const SERIES: Record<SaleKind, string> = { otica: "var(--series-otica)", joia: "var(--series-joia)" };

const RHYTHM_TONE: Record<Rhythm["key"], string> = {
  meta: "bg-[var(--ok-soft)] text-[var(--ok)]",
  ritmo: "bg-[var(--ok-soft)] text-[var(--ok)]",
  devagar: "bg-[var(--warning-soft)] text-[var(--warning)]",
  parada: "bg-[var(--danger-soft)] text-[var(--danger)]",
  inicio: "bg-[var(--surface-secondary)] text-[var(--muted)]",
};

export function RhythmBadge({ rhythm }: { rhythm: Rhythm }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", RHYTHM_TONE[rhythm.key])}><i aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />{rhythm.label}</span>;
}

/** Foto da vendedora com o anel da meta de mensagens do dia. Sem foto, mostra as iniciais. */
export function SellerAvatar({ name, photo, size = 72, sent, ideal }: { name: string; photo: string | null; size?: number; sent?: number; ideal?: number }) {
  const ring = sent !== undefined && ideal ? Math.min(1, sent / ideal) : null;
  const stroke = 4;
  const radius = size / 2 - stroke / 2;
  const length = 2 * Math.PI * radius;
  const inner = ring === null ? size : size - stroke * 2 - 6;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} title={ring === null ? name : `${name}: ${sent} de ${ideal} mensagens hoje`}>
      {ring === null ? null : (
        <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={stroke} />
          {ring > 0 ? <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--ok)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${length * ring} ${length}`} /> : null}
        </svg>
      )}
      {photo ? (
        // Foto pequena guardada como texto (data:); o otimizador de imagens não se aplica.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt={`Foto de ${name}`} className="rounded-full object-cover" style={{ width: inner, height: inner }} />
      ) : (
        <span aria-hidden className="inline-flex items-center justify-center rounded-full font-semibold text-white" style={{ width: inner, height: inner, fontSize: inner * 0.36, background: "radial-gradient(circle at 32% 28%, #c8913f 0%, #8c6239 60%, #6b4826 100%)" }}>{initials(name)}</span>
      )}
    </span>
  );
}

/** Vendido na semana contra a meta da semana. O traço mostra onde deveria estar hoje. */
export function GoalBars({ goal, week, today }: { goal: Goal; week: SalesSum; today: string }) {
  const pace = weekPace(today);
  return (
    <div className="flex flex-col gap-3">
      {(["otica", "joia"] as const).map((kind) => {
        const sold = Number(week[kind]);
        const target = goal[kind] === null ? null : Number(goal[kind]);
        const done = target ? percent(sold, target) : 0;
        return (
          <div key={kind}>
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold"><i aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[kind] }} />{SALE_LABEL[kind]}</span>
              <span className="tabular"><b>{money(sold)}</b>{target ? <span className="text-[var(--muted)]"> de {money(target)}</span> : null}</span>
            </p>
            {target ? (
              <div className="relative mt-1.5 h-2.5 rounded-full bg-[var(--surface-secondary)]" role="img" aria-label={`${done}% da meta de ${SALE_LABEL[kind]}`} title={`${done}% da meta. Para o dia de hoje, o esperado é ${pace.expected}%.`}>
                <i className="block h-full rounded-full" style={{ width: `${Math.min(100, done)}%`, background: SERIES[kind] }} />
                <span className="absolute -top-1 h-[18px] w-0.5 rounded bg-[var(--ink)]" style={{ left: `min(calc(100% - 2px), ${pace.expected}%)` }} />
              </div>
            ) : null}
            <p className="mt-1 text-xs text-[var(--muted)]">{target ? `${done}% da meta · ` : ""}{goalText(sold, target, today)}</p>
          </div>
        );
      })}
    </div>
  );
}

/** Meta em uma linha: vendido, quanto da meta e a barra. "celular" mostra o nome só onde não há cabeçalho de coluna. */
export function GoalLine({ kind, sold, goal, today, labeled, detailed }: { kind: SaleKind; sold: number; goal: number | null; today: string; labeled?: boolean | "celular"; detailed?: boolean }) {
  const pace = weekPace(today);
  const value = Number(sold);
  const target = goal === null ? null : Number(goal);
  const done = target ? percent(value, target) : 0;
  return (
    <div className="min-w-0">
      {labeled ? <p className={cn("text-sm font-semibold", labeled === "celular" && "@5xl:sr-only")}>{SALE_LABEL[kind]}</p> : null}
      <p className="tabular flex flex-wrap items-baseline justify-between gap-x-2 text-sm"><b>{money(value)}</b><span className="text-xs text-[var(--muted)]">{target ? `${done}% de ${money(target)}` : "sem meta"}</span></p>
      <div className="relative mt-1.5 h-2 rounded-full bg-[var(--surface-secondary)]" title={target ? `${goalText(value, target, today)}. Para hoje, o esperado é ${pace.expected}%.` : undefined}>
        {target ? <><i className="block h-full rounded-full" style={{ width: `${Math.min(100, done)}%`, background: SERIES[kind] }} /><span className="absolute -top-[3px] h-3.5 w-0.5 rounded bg-[var(--ink)]" style={{ left: `min(calc(100% - 2px), ${pace.expected}%)` }} /></> : null}
      </div>
      {detailed && target ? <p className="mt-1 text-xs text-[var(--muted)]">{goalText(value, target, today)}</p> : null}
    </div>
  );
}

/** Compras da planilha por ano. O ano recente aparece em destaque. */
export function YearBars({ byYear, recentYear }: { byYear: Record<string, YearSum>; recentYear: number }) {
  const known = Object.keys(byYear).map(Number);
  const last = Math.max(recentYear, ...known);
  const years = Array.from({ length: 5 }, (_, index) => last - 4 + index);
  const max = Math.max(1, ...years.map((year) => Number(byYear[year]?.total ?? 0)));
  return (
    <div className="flex h-44 items-end gap-2">
      {years.map((year) => {
        const row = byYear[year] ?? { customers: 0, total: 0 };
        const recent = year >= recentYear;
        return (
          <div key={year} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${year}: ${row.customers} clientes, ${money(row.total)}`}>
            <span className="tabular whitespace-nowrap text-[11px] font-semibold">{row.total ? compact(row.total) : "0"}</span>
            <i className="mt-1 block w-full max-w-12 rounded-t" style={{ height: `${Math.max(1.5, (row.total / max) * 58)}%`, background: recent ? "var(--ok)" : "color-mix(in srgb, var(--muted) 45%, var(--surface))" }} />
            <span className={cn("mt-1 text-xs", recent ? "font-bold" : "text-[var(--muted)]")}>{year}</span>
            <span className="whitespace-nowrap text-[10px] text-[var(--muted)]">{row.customers} cli.</span>
            <span className={cn("text-[10px]", recent ? "font-semibold text-[var(--ok)]" : "invisible")}>recente</span>
          </div>
        );
      })}
    </div>
  );
}

function compact(value: number) {
  return value >= 1000000 ? `${(value / 1000000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi` : value >= 1000 ? `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: value < 10000 ? 1 : 0 })} mil` : String(Math.round(value));
}

/** Compara o que os clientes gastaram agora com o que costumavam gastar. */
export function UpliftText({ sales }: { sales: Pick<SalesSum, "compared" | "previous"> }) {
  const previous = Number(sales.previous);
  if (!previous) return <span className="text-[var(--muted)]">A comparação com compras anteriores aparece na primeira venda registrada.</span>;
  const rise = Math.round((Number(sales.compared) / previous - 1) * 100);
  return <span>Gastaram <b>{money(sales.compared)}</b>; antes costumavam gastar <b>{money(previous)}</b>: <b className={rise >= 0 ? "text-[var(--ok)]" : "text-[var(--danger)]"}>{rise >= 0 ? "subiu" : "caiu"} {Math.abs(rise)}%</b>.</span>;
}
