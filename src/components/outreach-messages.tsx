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
  vaivir: "bg-[color-mix(in_srgb,var(--accent)_22%,var(--surface))] text-[var(--accent-strong)]",
  comprou: "bg-[var(--ok-soft)] text-[var(--ok)]",
  naoquer: "bg-[var(--danger-soft)] text-[var(--danger)]",
};
const FILTERS: OutreachStatus[] = ["avisado", "respondeu", "vaivir", "comprou", "naoquer"];
const label = (status: OutreachStatus) => (status === "avisado" ? "Sem resposta" : STATUS_INFO[status]?.label ?? status);

const shortDay = (at: string) => { const day = dayOf(at); return `${day.slice(8)}/${day.slice(5, 7)}`; };

function StatusChip({ status }: { status: OutreachStatus }) {
  return <span className={cn("shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold", TONE[status] ?? "bg-[var(--surface-secondary)] text-[var(--muted)]")}>{label(status)}</span>;
}

/** O texto em balão, como no WhatsApp, e o que a vendedora marcou depois. */
function Conversation({ item }: { item: OutreachMessage }) {
  const steps = [{ text: "Abriu a mensagem no WhatsApp", at: item.at }];
  if (item.status_at && item.status !== "avisado") steps.push({ text: `Marcou "${label(item.status)}"`, at: item.status_at });
  return (
    <>
      <div className="flex justify-end rounded-2xl bg-[var(--chat-bg)] p-3 sm:p-5">
        <div className="max-w-md rounded-2xl rounded-tr bg-[var(--ok-soft)] px-3.5 py-3 text-[15px] leading-relaxed shadow-sm">
          <p className="whitespace-pre-wrap break-words">{item.message}</p>
          <p className="tabular mt-1 text-right text-xs text-[var(--muted)]">{hourOf(item.at)}</p>
        </div>
      </div>
      <h3 className="mt-4 text-sm font-semibold">O que aconteceu</h3>
      <ul className="mt-1 text-sm">
        {steps.map((step) => <li key={step.text} className="flex min-h-10 items-center justify-between gap-3 border-t border-[var(--line)] first:border-0"><span>{step.text}</span><span className="tabular shrink-0 text-[var(--muted)]">{shortDay(step.at)} às {hourOf(step.at)}</span></li>)}
      </ul>
    </>
  );
}

/** Lista curta de uma vendedora: cliente, hora e situação. Tocar no cliente abre o texto. */
export function MessageList({ messages, today }: { messages: OutreachMessage[]; today: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="max-h-[60vh] overflow-y-auto">
      {[...new Set(messages.map((item) => dayOf(item.at)))].map((day) => {
        const rows = messages.filter((item) => dayOf(item.at) === day);
        return (
          <section key={day}>
            <h5 className="sticky top-0 z-[1] flex flex-wrap items-baseline justify-between gap-2 bg-[var(--surface-secondary)] px-4 py-2 text-sm font-semibold">{dayTitle(day, today)}<span className="text-xs font-normal text-[var(--muted)]">{plural(rows.length, "mensagem", "mensagens")}</span></h5>
            <ul className="divide-y divide-[var(--line)]">
              {rows.map((item) => {
                const isOpen = picked === item.id;
                return (
                  <li key={item.id}>
                    <button type="button" aria-expanded={isOpen} onClick={() => setPicked(isOpen ? null : item.id)} className="grid min-h-12 w-full grid-cols-[2.75rem_minmax(0,1fr)_auto_1rem] items-center gap-3 px-4 py-2 text-left text-sm hover:bg-[var(--background)]">
                      <span className="tabular text-[var(--muted)]">{hourOf(item.at)}</span>
                      <b className="break-words font-semibold">{properName(item.customer)}</b>
                      <StatusChip status={item.status} />
                      <ChevronDown size={16} aria-hidden className={cn("text-[var(--muted)] transition", isOpen && "rotate-180")} />
                    </button>
                    {isOpen ? <div className="px-4 pb-4"><Conversation item={item} /></div> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Para quem cada vendedora mandou, a que horas, o texto e no que deu. Só consulta. */
export function OutreachMessages({ messages, sellers, initialSeller, today }: { messages: OutreachMessage[]; sellers: { id: string; name: string }[]; initialSeller: string; today: string }) {
  const [seller, setSeller] = useState(sellers.some((item) => item.id === initialSeller) ? initialSeller : "");
  const [status, setStatus] = useState<OutreachStatus | "">("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(100);

  const ofSeller = seller ? messages.filter((item) => item.seller_id === seller) : messages;
  const term = plain(query);
  const found = ofSeller.filter((item) => (!status || item.status === status) && (!term || plain(item.customer).includes(term)));
  const shown = found.slice(0, limit);
  // No computador sempre há uma mensagem aberta ao lado; no celular ela abre embaixo da linha tocada.
  const current = shown.find((item) => item.id === picked) ?? shown[0];
  const days = [...new Set(shown.map((item) => dayOf(item.at)))];
  const chip = (active: boolean) => cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold", active ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "border-[var(--line)] bg-[var(--surface)]");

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
        <label className="flex min-h-11 flex-1 basis-full items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 sm:basis-auto">
          <Search size={16} aria-hidden className="text-[var(--muted)]" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar cliente" placeholder="Buscar pelo nome do cliente" className="h-10 w-full bg-transparent text-sm outline-none" />
        </label>
        <select aria-label="Situação" value={status} onChange={(event) => setStatus(event.target.value as OutreachStatus | "")} className="min-h-11 w-full rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-semibold sm:w-auto">
          <option value="">Todas as situações</option>
          {FILTERS.map((key) => <option key={key} value={key}>{label(key)} ({ofSeller.filter((item) => item.status === key).length})</option>)}
        </select>
      </div>

      {current ? (
        <div className="@container"><div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <section aria-label="Mensagens enviadas" className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
            <div className="@4xl:max-h-[70vh] @4xl:overflow-y-auto">
              {days.map((day) => {
                const rows = shown.filter((item) => dayOf(item.at) === day);
                return (
                  <section key={day}>
                    <h2 className="sticky top-0 z-[1] flex flex-wrap items-baseline justify-between gap-2 bg-[var(--surface-secondary)] px-4 py-2 text-sm font-semibold">{dayTitle(day, today)}<span className="text-xs font-normal text-[var(--muted)]">{plural(rows.length, "mensagem", "mensagens")}</span></h2>
                    <ul className="divide-y divide-[var(--line)]">
                      {rows.map((item) => {
                        const isOpen = open && picked === item.id;
                        return (
                          <li key={item.id}>
                            <button type="button" aria-pressed={current.id === item.id} onClick={() => { setOpen(!isOpen); setPicked(item.id); }} className={cn("grid min-h-16 w-full grid-cols-[2.75rem_minmax(0,1fr)_auto_1rem] items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-[var(--background)]", current.id === item.id && "@4xl:bg-[var(--accent-soft)] @4xl:hover:bg-[var(--accent-soft)]")}>
                              <span className="tabular font-semibold">{hourOf(item.at)}</span>
                              <span className="min-w-0">
                                <b className="block break-words font-semibold">{properName(item.customer)}</b>
                                <span className="block text-xs text-[var(--muted)]">por {properName(item.seller)}</span>
                              </span>
                              <StatusChip status={item.status} />
                              <ChevronDown size={16} aria-hidden className={cn("text-[var(--muted)] transition @4xl:-rotate-90", isOpen && "rotate-180 @4xl:-rotate-90")} />
                            </button>
                            {isOpen ? <div className="px-4 pb-4 @4xl:hidden"><Conversation item={item} /></div> : null}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              {found.length > limit ? <button type="button" onClick={() => setLimit(limit + 100)} className="min-h-12 w-full border-t border-[var(--line)] text-sm font-semibold text-[var(--link)]">Mostrar mais ({found.length - limit})</button> : null}
            </div>
          </section>
          <section aria-label="Mensagem escolhida" aria-live="polite" className="sticky top-20 hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-6 @4xl:block">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="break-words text-2xl font-semibold tracking-tight">{properName(current.customer)}</h2>
                <p className="mt-0.5 text-[15px] text-[var(--muted)]">Enviada por {properName(current.seller)} em {shortDay(current.at)} às {hourOf(current.at)}</p>
              </div>
              <StatusChip status={current.status} />
            </div>
            <Conversation item={current} />
          </section>
        </div></div>
      ) : null}
      {!found.length ? <p className="rounded-[var(--radius-panel)] border border-dashed border-[var(--line)] bg-[var(--surface)] px-4 py-10 text-center text-sm text-[var(--muted)]">{messages.length ? "Nenhuma mensagem com esses filtros." : "Nenhuma mensagem neste período. As enviadas antes desta novidade não têm nome nem texto guardados."}</p> : null}
      <p className="text-xs text-[var(--muted)]">Entra na lista quando a vendedora toca em WhatsApp. Se ela mudar o texto dentro do WhatsApp, a mudança não aparece aqui. As mensagens ficam guardadas por 30 dias, sem o telefone do cliente.</p>
    </div>
  );
}
