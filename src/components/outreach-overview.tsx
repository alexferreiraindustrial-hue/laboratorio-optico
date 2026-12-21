import Link from "next/link";
import { CAMPAIGNS } from "@/lib/domain/outreach";
import { OUTREACH_PERIODS, type OutreachPeriodKey, type OutreachPeriodRow, type OutreachSummary } from "@/server/outreach";
import { cn } from "@/lib/utils";
import { OutreachIcon } from "./outreach-icons";

const brl = (value: number) => `R$ ${Math.round(Number(value)).toLocaleString("pt-BR")}`;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** "hoje", "ontem" ou "há 5 dias", contando em dias do calendário de São Paulo. */
function since(at: string | null, today: string) {
  if (!at) return "nunca";
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(at));
  const diff = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86400000);
  return diff <= 0 ? "hoje" : diff === 1 ? "ontem" : `há ${diff} dias`;
}

/** Resultado de todas as vendedoras. Usado pelo dono (painel) e pela gerente (só consulta). */
export function OutreachOverview({ data, period, basePath }: { data: OutreachSummary; period: OutreachPeriodKey; basePath: string }) {
  const { settings, sellers, today } = data;
  const rows = [...(data.period?.sellers ?? [])].sort((a, b) => b.bought - a.bought || b.answered - a.answered || b.sent - a.sent);
  const total = (key: keyof Pick<OutreachPeriodRow, "sent" | "reached" | "repeated" | "active_days" | "goal_days" | "answered" | "coming" | "bought" | "optout">) =>
    rows.reduce((acc, row) => acc + Number(row[key]), 0);
  const sum = (key: "customers" | "whatsapp" | "total" | "stopped" | "contacted" | "answered" | "coming" | "bought") => sellers.reduce((acc, row) => acc + Number(row[key]), 0);
  const sentToday = (id: string) => sellers.find((row) => row.id === id)?.days?.[today] ?? 0;
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(`${today}T12:00:00`);
    date.setDate(date.getDate() - (13 - i));
    const key = date.toISOString().slice(0, 10);
    return { key, label: key.slice(8), full: ddmm(key), value: sellers.reduce((acc, row) => acc + (row.days?.[key] ?? 0), 0) };
  });
  const dayMax = Math.max(1, ...days.map((day) => day.value));
  const range = data.period ? (data.period.from === data.period.to ? `hoje, ${ddmm(data.period.to)}` : `${ddmm(data.period.from)} a ${ddmm(data.period.to)}`) : "";

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-[var(--muted)]">
        Campanha do mês: <b className="text-[var(--ink)]">{CAMPAIGNS[settings.campaign]?.label ?? "Promoção"}</b>
        {settings.promo ? <> · {settings.promo}</> : null} · limite por vendedora: ideal {settings.daily_ideal}, máximo {settings.daily_max} mensagens por dia
      </p>

      <nav className="flex flex-wrap gap-1.5" aria-label="Período">
        {(Object.keys(OUTREACH_PERIODS) as OutreachPeriodKey[]).map((key) => (
          <Link key={key} href={`${basePath}?periodo=${key}`} scroll={false}
            className={cn("inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-semibold",
              key === period ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--link)]")}>
            {OUTREACH_PERIODS[key]}
          </Link>
        ))}
        <span className="self-center text-xs text-[var(--muted)]">{range}</span>
      </nav>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile icon="enviado" label="Mensagens enviadas" value={String(total("sent"))} hint={`${total("active_days") ? (total("sent") / total("active_days")).toFixed(1) : 0} por dia trabalhado`} />
        <Tile icon="clientes" label="Clientes avisados" value={String(total("reached"))} hint={`${total("reached") - total("repeated")} novos · ${total("repeated")} de novo`} />
        <Tile icon="respondeu" label="Responderam" value={String(total("answered"))} hint={`${pct(total("answered"), total("reached"))}% dos avisados`} />
        <Tile icon="vaivir" label="Vão vir na loja" value={String(total("coming"))} hint="inclui quem já comprou" />
        <Tile icon="comprou" label="Compraram" value={String(total("bought"))} hint={`${pct(total("bought"), total("reached"))}% dos avisados`} />
        <Tile icon="sumido" label="Não querem receber" value={String(total("optout"))} hint="não recebem mais" />
      </section>

      {rows.length ? (
        <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
          <p className="px-3 pt-3 text-xs font-medium text-[var(--muted)]">Desempenho de cada vendedora no período · quem mais vendeu aparece primeiro</p>
          <table className="mt-2 w-full min-w-[980px] text-left text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
            <thead className="bg-[var(--background)] text-xs text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">Vendedora</th>
                <th className="px-3 py-2 text-right">Mensagens</th>
                <th className="px-3 py-2 text-right">Por dia</th>
                <th className="px-3 py-2 text-right" title={`Dias com ${settings.daily_ideal} mensagens ou mais`}>Dias na meta</th>
                <th className="px-3 py-2 text-right">Avisados</th>
                <th className="px-3 py-2 text-right">Responderam</th>
                <th className="px-3 py-2 text-right">Vão vir</th>
                <th className="px-3 py-2 text-right">Compraram</th>
                <th className="px-3 py-2 text-right">Não querem</th>
                <th className="px-3 py-2 text-right">Hoje</th>
                <th className="px-3 py-2">Última mensagem</th>
                <th className="px-3 py-2">Planilha</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const todayCount = sentToday(row.id);
                const idle = since(row.last_sent_at, today);
                return (
                  <tr key={row.id} className="border-t border-[var(--line)]">
                    <td className="px-3 py-2 font-semibold">{row.name}</td>
                    <td className="tabular px-3 py-2 text-right font-semibold">{row.sent}</td>
                    <td className="tabular px-3 py-2 text-right">{row.active_days ? (row.sent / row.active_days).toFixed(1) : "-"}<span className="text-xs text-[var(--muted)]"> · {row.active_days} dia{row.active_days === 1 ? "" : "s"}</span></td>
                    <td className="tabular px-3 py-2 text-right">{row.goal_days}</td>
                    <td className="tabular px-3 py-2 text-right">{row.reached}<span className="text-xs text-[var(--muted)]"> · {row.repeated} de novo</span></td>
                    <td className="tabular px-3 py-2 text-right">{row.answered}<span className="text-xs text-[var(--muted)]"> · {pct(row.answered, row.reached)}%</span></td>
                    <td className="tabular px-3 py-2 text-right">{row.coming}</td>
                    <td className="tabular px-3 py-2 text-right font-semibold text-[var(--ok)]">{row.bought}<span className="text-xs font-normal text-[var(--muted)]"> · {pct(row.bought, row.reached)}%</span></td>
                    <td className="tabular px-3 py-2 text-right">{row.optout}</td>
                    <td className={cn("tabular px-3 py-2 text-right font-semibold", todayCount >= settings.daily_max ? "text-[var(--danger)]" : todayCount >= settings.daily_ideal ? "text-[var(--ok)]" : "")}>{todayCount}</td>
                    <td className={cn("px-3 py-2 text-xs", /há ([3-9]|\d\d)/.test(idle) || idle === "nunca" ? "font-semibold text-[var(--danger)]" : "text-[var(--muted)]")}>{idle}</td>
                    <td className="px-3 py-2 text-xs text-[var(--muted)]">{row.sheet_at ? since(row.sheet_at, today) : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      <section className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4">
        <p className="text-xs font-medium text-[var(--muted)]">Mensagens por dia, todas as vendedoras (últimos 14 dias)</p>
        <div className="mt-3 flex h-24 items-end gap-1">
          {days.map((day) => (
            <div key={day.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${day.full}: ${day.value} mensagens`}>
              <span className="tabular text-[10px] font-semibold">{day.value || ""}</span>
              <i className="block w-full rounded-t bg-[var(--ok)]" style={{ height: `${Math.max(2, (day.value / dayMax) * 70)}%` }} />
              <span className="text-[9px] text-[var(--muted)]">{day.label}</span>
            </div>
          ))}
        </div>
      </section>

      {sellers.length ? (
        <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
          <p className="px-3 pt-3 text-xs font-medium text-[var(--muted)]">
            Lista de cada vendedora (última planilha carregada) · no total: {sum("customers")} clientes, {sum("whatsapp")} com WhatsApp, {brl(sum("total"))} já comprados, {sum("stopped")} parados há 2+ anos
          </p>
          <table className="mt-2 w-full min-w-[760px] text-left text-sm [&_td]:whitespace-nowrap [&_th]:whitespace-nowrap">
            <thead className="bg-[var(--background)] text-xs text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">Vendedora</th>
                <th className="px-3 py-2 text-right">Clientes</th>
                <th className="px-3 py-2 text-right">Já compraram</th>
                <th className="px-3 py-2 text-right">Parados</th>
                <th className="px-3 py-2">Avisados desde o início</th>
                <th className="px-3 py-2 text-right">Responderam</th>
                <th className="px-3 py-2 text-right">Compraram</th>
              </tr>
            </thead>
            <tbody>
              {sellers.map((row) => (
                <tr key={row.id} className="border-t border-[var(--line)]">
                  <td className="px-3 py-2 font-semibold">{row.name}</td>
                  <td className="tabular px-3 py-2 text-right">{row.customers}<span className="text-xs text-[var(--muted)]"> · {row.whatsapp} zap</span></td>
                  <td className="tabular px-3 py-2 text-right">{brl(row.total)}</td>
                  <td className="tabular px-3 py-2 text-right">{row.stopped}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 rounded-full bg-[var(--surface-secondary)]"><i className="block h-full rounded-full bg-[var(--ok)]" style={{ width: `${Math.min(100, pct(row.contacted, row.whatsapp))}%` }} /></div>
                      <span className="tabular text-xs">{row.contacted} · {pct(row.contacted, row.whatsapp)}% da lista</span>
                    </div>
                  </td>
                  <td className="tabular px-3 py-2 text-right">{row.answered}<span className="text-xs text-[var(--muted)]"> · {pct(row.answered, row.contacted)}%</span></td>
                  <td className="tabular px-3 py-2 text-right font-semibold text-[var(--ok)]">{row.bought}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-[var(--radius-panel)] border border-dashed border-[var(--line)] bg-[var(--surface)] p-8 text-center">
          <OutreachIcon name="planilha" size={56} />
          <b>Nenhuma vendedora carregou a planilha ainda</b>
          <span className="max-w-md text-sm text-[var(--muted)]">Cada vendedora entra na área dela (lab.oticahub.com/vendedor), toca em &quot;Meus clientes&quot; e carrega a planilha de compradores.</span>
        </div>
      )}
    </div>
  );
}

function Tile({ icon, label, value, hint }: { icon: Parameters<typeof OutreachIcon>[0]["name"]; label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-h-16 items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5">
      <OutreachIcon name={icon} size={36} />
      <div className="min-w-0">
        <b className="tabular block text-lg font-semibold leading-none">{value}</b>
        <span className="mt-1 block text-xs font-medium leading-tight text-[var(--muted)]">{label}</span>
        {hint ? <span className="block text-[11px] leading-tight text-[var(--muted)]">{hint}</span> : null}
      </div>
    </div>
  );
}
