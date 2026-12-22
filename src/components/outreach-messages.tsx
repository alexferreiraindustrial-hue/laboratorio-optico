"use client";

import { ChevronDown, Search } from "lucide-react";
import { useState } from "react";
import { STATUS_INFO, type OutreachStatus } from "@/lib/domain/outreach";
import { plural, properName } from "@/lib/domain/outreach-board";
import { cn } from "@/lib/utils";
import type { OutreachMessage } from "@/server/outreach";

const ZONE = "America/Sao_Paulo";
const dayOf = (at: string) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(at));
const hourOf = (at: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(at));
const dayTitle = (day: string, today: string) => {
  const text = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" }).format(new Date(`${day}T12:00:00Z`));
  return day === today ? `Hoje, ${text}` : text.charAt(0).toUpperCase() + text.slice(1);
};
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const TONE: Partial<Record<OutreachStatus, string>> = {
  respondeu: "bg-[var(--warning-soft)] text-[var(--warning)]",
  vaivir: "bg-[var(--accent-soft)] text-[var(--accent-strong)]",
  comprou: "bg-[var(--ok-soft)] text-[var(--ok)]",
  naoquer: "bg-[var(--danger-soft)] text-[var(--danger)]",
};
const FILTERS: OutreachStatus[] = ["avisado", "respondeu", "vaivir", "comprou", "naoquer"];
const label = (status: OutreachStatus) => (status === "avisado" ? "Sem resposta" : STATUS_INFO[status]?.label ?? status);

/** Para quem cada vendedora mandou, a que horas, o texto e no que deu. Só consulta. */
export function OutreachMessages({ messages, sellers, initialSeller, today }: { messages: OutreachMessage[]; sellers: { id: string; name: string }[]; initialSeller: string; today: string }) {
  const [seller, setSeller] = useState(sellers.some((item) => item.id === initialSeller) ? initialSeller : "");
  const [status, setStatus] = useState<OutreachStatus | "">("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(100);

  const ofSeller = seller ? messages.filter((item) => item.seller_id === seller) : messages;
  const term = plain(query);
  const found = ofSeller.filter((item) => (!status || item.status === status) && (!term || plain(item.customer).includes(term)));
  const shown = found.slice(0, limit);
  const days = [...new Set(shown.map((item) => dayOf(item.at)))];
  const chip = (active: boolean) => cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold", active ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]");

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Vendedora" className="flex flex-wrap gap-1.5">
        {[{ id: "", name: "Todas" }, ...sellers].map((item) => (
          <button key={item.id} type="button" aria-pressed={seller === item.id} onClick={() => setSeller(item.id)} className={chip(seller === item.id)}>
            {item.id ? properName(item.name) : item.name}
            <span className="tabular text-xs opacity-80">{item.id ? messages.filter((row) => row.seller_id === item.id).length : messages.length}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex min-h-11 flex-1 basis-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 sm:basis-auto">
          <Search size={16} aria-hidden className="text-[var(--muted)]" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar cliente" placeholder="Buscar pelo nome do cliente" className="h-10 w-full bg-transparent text-sm outline-none" />
        </label>
        <select aria-label="Situação" value={status} onChange={(event) => setStatus(event.target.value as OutreachStatus | "")} className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold sm:w-auto">
          <option value="">Todas as situações</option>
          {FILTERS.map((key) => <option key={key} value={key}>{label(key)} ({ofSeller.filter((item) => item.status === key).length})</option>)}
        </select>
      </div>

      {days.map((day) => {
        const rows = shown.filter((item) => dayOf(item.at) === day);
        return (
          <section key={day} className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
            <h2 className="flex flex-wrap items-baseline justify-between gap-2 bg-[var(--background)] px-4 py-2.5 text-sm font-semibold">{dayTitle(day, today)}<span className="text-xs font-normal text-[var(--muted)]">{plural(rows.length, "mensagem", "mensagens")}</span></h2>
            <ul>
              {rows.map((item) => {
                const isOpen = open === item.id;
                return (
                  <li key={item.id} className="border-t border-[var(--line)]">
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : item.id)} className="grid w-full grid-cols-[3rem_minmax(0,1fr)_auto_1rem] items-center gap-3 px-4 py-3 text-left text-sm hover:bg-[var(--background)]">
                      <span className="tabular font-semibold">{hourOf(item.at)}</span>
                      <span className="min-w-0">
                        <b className="block break-words font-semibold sm:truncate">{properName(item.customer)}</b>
                        <span className="block truncate text-xs text-[var(--muted)]">{seller ? item.message : `por ${properName(item.seller)}`}</span>
                      </span>
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", TONE[item.status] ?? "bg-[var(--surface-secondary)] text-[var(--muted)]")}>{label(item.status)}</span>
                      <ChevronDown size={16} aria-hidden className={cn("text-[var(--muted)] transition", isOpen && "rotate-180")} />
                    </button>
                    {isOpen ? (
                      <div className="px-4 pb-4 sm:pl-[4.75rem]">
                        <p className="max-w-xl whitespace-pre-wrap break-words rounded-lg bg-[var(--ok-soft)] p-3 text-sm leading-relaxed">{item.message}</p>
                        <p className="mt-2 text-xs text-[var(--muted)]">
                          {properName(item.seller)} abriu esta mensagem às {hourOf(item.at)}.
                          {item.status_at && item.status !== "avisado" ? ` Marcou "${label(item.status)}" em ${dayOf(item.status_at).slice(8)}/${dayOf(item.status_at).slice(5, 7)} às ${hourOf(item.status_at)}.` : ""}
                        </p>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {found.length > limit ? <button type="button" onClick={() => setLimit(limit + 100)} className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-sm font-semibold text-[var(--link)]">Mostrar mais ({found.length - limit})</button> : null}
      {!found.length ? <p className="rounded-[var(--radius-panel)] border border-dashed border-[var(--line)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--muted)]">{messages.length ? "Nenhuma mensagem com esses filtros." : "Nenhuma mensagem neste período. As enviadas antes desta novidade não têm nome nem texto guardados."}</p> : null}
      <p className="text-xs text-[var(--muted)]">Entra na lista quando a vendedora toca em WhatsApp. Se ela mudar o texto dentro do WhatsApp, a mudança não aparece aqui. As mensagens ficam guardadas por 30 dias, sem o telefone do cliente.</p>
    </div>
  );
}
