"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { plural } from "@/lib/domain/outreach-board";
import { cn } from "@/lib/utils";
import type { OutreachMessage } from "@/server/outreach";
import { MessageList } from "./outreach-messages";

type Props = {
  className?: string;
  name: string;
  head: ReactNode;
  started: boolean;
  /** Enviadas na semana, pela contagem. Pode ser maior que a lista: antes o sistema não guardava o nome. */
  sent: number;
  messages: OutreachMessage[] | null;
  allHref: string;
  today: string;
  editor: ReactNode;
  children: ReactNode;
};

/** Linha da vendedora: tocar na foto, no nome ou em Mensagens mostra para quem ela mandou nesta semana. */
export function SellerRowShell({ className, name, head, started, sent, messages, allHref, today, editor, children }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const toggle = { type: "button" as const, onClick: () => setOpen(!open), "aria-expanded": open, "aria-controls": open ? panel : undefined };
  const unnamed = Math.max(0, sent - (messages?.length ?? 0));
  return (
    <li className={className}>
      <button {...toggle} aria-label={`Ver para quem ${name} mandou mensagem`} className="col-span-2 -m-1.5 flex min-w-0 items-center gap-3 rounded-2xl p-1.5 text-left hover:bg-[var(--background)] @2xl:col-span-1">{head}</button>
      {children}
      {started ? (
        <button {...toggle} aria-label={`Mensagens de ${name}`} className={cn("inline-flex min-h-11 items-center justify-center gap-1 rounded-full border px-2.5 text-sm font-semibold", open ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "border-[var(--line)] hover:bg-[var(--background)]")}>
          Mensagens<ChevronDown size={14} aria-hidden className={cn("shrink-0 transition", open && "rotate-180")} />
        </button>
      ) : null}
      {editor}
      {open ? (
        <section id={panel} aria-label={`Mensagens de ${name}`} className="col-span-full overflow-hidden rounded-xl border border-[var(--line)]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2">
            <h4 className="text-sm font-semibold">Para quem {name} mandou nesta semana</h4>
            {messages?.length ? <Link href={allHref} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--link)]">Abrir em Mensagens <ArrowRight size={14} aria-hidden /></Link> : null}
          </div>
          {messages?.length ? <MessageList messages={messages} today={today} /> : null}
          {!messages ? <p className="border-t border-[var(--line)] px-4 py-4 text-sm">Não foi possível carregar as mensagens. Atualize a página.</p>
            : unnamed ? <p className="border-t border-[var(--line)] px-4 py-3 text-sm text-[var(--muted)]">{plural(unnamed, "mensagem", "mensagens")} desta semana sem o nome do cliente: {unnamed === 1 ? "foi enviada" : "foram enviadas"} antes de o sistema começar a guardar os nomes.</p>
            : !messages.length ? <p className="border-t border-[var(--line)] px-4 py-4 text-sm text-[var(--muted)]">{name} ainda não mandou mensagem nesta semana.</p> : null}
        </section>
      ) : null}
    </li>
  );
}
