import Link from "next/link";
import { CAMPAIGNS } from "@/lib/domain/outreach";
import { OUTREACH_PERIODS, type OutreachMessage, type OutreachPeriodKey, type OutreachSummary } from "@/server/outreach";
import { cn } from "@/lib/utils";
import { properName, type OutreachTab } from "@/lib/domain/outreach-board";
import type { ReactNode } from "react";
import { OutreachDetails, OutreachWeek } from "./outreach-board";
import { OutreachIcon } from "./outreach-icons";
import { OutreachMessages } from "./outreach-messages";

const brl = (value: number) => `R$ ${Math.round(Number(value)).toLocaleString("pt-BR")}`;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

const TABS: [OutreachTab, string][] = [["semana", "Semana"], ["mensagens", "Mensagens"], ["detalhes", "Detalhes"]];

type Props = { data: OutreachSummary; period: OutreachPeriodKey; basePath: string; tab: OutreachTab; seller: string; messages: { data: OutreachMessage[] | null; error: string | null } | null; settingsForm?: ReactNode };

/** Acompanhamento das vendedoras, para o dono e para a gerente: semana, mensagens enviadas e detalhes. */
export function OutreachOverview({ data, period, basePath, tab, seller, messages, settingsForm }: Props) {
  const { settings } = data;
  const pill = (active: boolean) => cn("inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold", active ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "border-[var(--line)] bg-[var(--surface)]");
  const periods = (Object.keys(OUTREACH_PERIODS) as OutreachPeriodKey[]).filter((key) => tab === "detalhes" || ["hoje", "semana", "30d"].includes(key));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Acompanhamento" className="grid w-full grid-cols-3 rounded-full bg-[var(--surface)] p-1 sm:w-auto">
          {TABS.map(([key, label]) => (
            <Link key={key} href={`${basePath}?aba=${key}`} aria-current={tab === key ? "page" : undefined}
              className={cn("inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold", tab === key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--muted)] hover:text-[var(--ink)]")}>{label}</Link>
          ))}
        </nav>
        {tab === "semana" ? null : (
          <nav className="flex flex-wrap gap-1.5" aria-label="Período">
            {periods.map((key) => <Link key={key} href={`${basePath}?aba=${tab}&periodo=${key}${seller ? `&v=${seller}` : ""}`} scroll={false} aria-current={key === period ? "true" : undefined} className={pill(key === period)}>{OUTREACH_PERIODS[key]}</Link>)}
          </nav>
        )}
      </div>

      {tab === "semana" ? <OutreachWeek data={data} messages={messages?.data ?? null} messagesHref={(id) => `${basePath}?aba=mensagens&v=${id}`} /> : null}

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

/** A lista de cada vendedora, pela última planilha carregada. */
function OutreachTables({ data }: { data: OutreachSummary }) {
  const { sellers } = data;
  const sum = (key: "customers" | "whatsapp" | "total" | "stopped") => sellers.reduce((acc, row) => acc + Number(row[key]), 0);
  return (
    <>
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
                  <td className="px-3 py-2 font-semibold">{properName(row.name)}</td>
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
