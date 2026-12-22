import Link from "next/link";
import { CAMPAIGNS } from "@/lib/domain/outreach";
import { OUTREACH_PERIODS, type OutreachMessage, type OutreachPeriodKey, type OutreachSummary } from "@/server/outreach";
import { cn } from "@/lib/utils";
import type { OutreachTab } from "@/lib/domain/outreach-board";
import type { ReactNode } from "react";
import { OutreachDetails, OutreachWeek } from "./outreach-board";
import { OutreachIcon } from "./outreach-icons";
import { OutreachMessages } from "./outreach-messages";

const brl = (value: number) => `R$ ${Math.round(Number(value)).toLocaleString("pt-BR")}`;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** "hoje", "ontem" ou "há 5 dias", contando em dias do calendário de São Paulo. */
function since(at: string | null, today: string) {
  if (!at) return "nunca";
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(at));
  const diff = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86400000);
  return diff <= 0 ? "hoje" : diff === 1 ? "ontem" : `há ${diff} dias`;
}

const TABS: [OutreachTab, string][] = [["semana", "Semana"], ["mensagens", "Mensagens"], ["detalhes", "Detalhes"]];

type Props = { data: OutreachSummary; period: OutreachPeriodKey; basePath: string; tab: OutreachTab; seller: string; messages: { data: OutreachMessage[] | null; error: string | null } | null; settingsForm?: ReactNode };

/** Acompanhamento das vendedoras, para o dono e para a gerente: semana, mensagens enviadas e detalhes. */
export function OutreachOverview({ data, period, basePath, tab, seller, messages, settingsForm }: Props) {
  const { settings } = data;
  const pill = (active: boolean) => cn("inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-semibold", active ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--link)]");
  const periods = (Object.keys(OUTREACH_PERIODS) as OutreachPeriodKey[]).filter((key) => tab === "detalhes" || ["hoje", "semana", "30d"].includes(key));
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Acompanhamento" className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1 sm:max-w-lg">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`${basePath}?aba=${key}`} aria-current={tab === key ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold", tab === key ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "text-[var(--muted)] hover:bg-[var(--background)]")}>{label}</Link>
        ))}
      </nav>

      {tab === "semana" ? (
        <OutreachWeek data={data} messagesHref={(id) => `${basePath}?aba=mensagens&v=${id}`} />
      ) : (
        <nav className="flex flex-wrap gap-1.5" aria-label="Período">
          {periods.map((key) => <Link key={key} href={`${basePath}?aba=${tab}&periodo=${key}${seller ? `&v=${seller}` : ""}`} scroll={false} aria-current={key === period ? "true" : undefined} className={pill(key === period)}>{OUTREACH_PERIODS[key]}</Link>)}
        </nav>
      )}

      {tab === "mensagens" ? (
        messages?.data ? <OutreachMessages key={`${period}-${seller}`} messages={messages.data} sellers={data.board.sellers.filter((item) => item.started)} initialSeller={seller} today={data.today} />
          : <p className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-6 text-center text-sm">{messages?.error ?? "Não foi possível carregar as mensagens."}</p>
      ) : null}

      {tab === "detalhes" ? (
        <>
          {settingsForm ?? <p className="text-sm text-[var(--muted)]">Campanha do mês: <b className="text-[var(--ink)]">{CAMPAIGNS[settings.campaign]?.label ?? "Promoção"}</b>{settings.promo ? <> · {settings.promo}</> : null} · ideal de {settings.daily_ideal} mensagens por dia, máximo {settings.daily_max}</p>}
          <OutreachDetails data={data} periodLabel={OUTREACH_PERIODS[period]} />
          <OutreachTables data={data} />
        </>
      ) : null}
    </div>
  );
}

function OutreachTables({ data }: { data: OutreachSummary }) {
  const { settings, sellers, today } = data;
  const rows = [...(data.period?.sellers ?? [])].sort((a, b) => b.bought - a.bought || b.answered - a.answered || b.sent - a.sent);
  const sum = (key: "customers" | "whatsapp" | "total" | "stopped" | "contacted" | "answered" | "coming" | "bought") => sellers.reduce((acc, row) => acc + Number(row[key]), 0);
  const sentToday = (id: string) => sellers.find((row) => row.id === id)?.days?.[today] ?? 0;
  return (
    <>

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
    </>
  );
}
