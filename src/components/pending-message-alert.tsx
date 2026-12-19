"use client";

import { Bell, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { loadPendingMessageAlerts, type PendingMessageSummary } from "@/server/message-alerts";

const ALL_PENDING = "/recados?pendentes=1";
const POLL_MS = 60_000;

function orderMessagesHref(orderId: string) {
  return `/laboratorio/${encodeURIComponent(orderId)}#recados-da-os`;
}

export function PendingMessageAlert() {
  const [summary, setSummary] = useState<PendingMessageSummary | null>(null);

  useEffect(() => {
    let stopped = false;
    let pending = false;
    let initialized = false;
    let latestSeen = 0;
    const poll = async () => {
      if (stopped || pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const result = await loadPendingMessageAlerts();
        if (stopped) return;
        if (!result) {
          setSummary(null);
          return;
        }
        const added = result.alerts.find((message) => Date.parse(message.createdAt) > latestSeen);
        if (initialized && added) {
          toast.info(`Novo recado na OS ${added.number}`, { id: `recado-${added.id}` });
        }
        latestSeen = Math.max(latestSeen, ...result.alerts.map((message) => Date.parse(message.createdAt) || 0));
        initialized = true;
        setSummary(result);
      } catch {
        // Mantém o último resultado confiável; uma falha não apaga pendências.
      } finally {
        pending = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    window.addEventListener("focus", poll);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
    };
  }, []);

  if (!summary?.total) return null;
  return (
    <aside aria-label="Recados sem resposta" className="no-print mb-4 flex flex-col gap-2 rounded-xl border border-[var(--warning)] bg-[var(--warning-soft)] px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center">
      <p className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
        <Bell size={17} aria-hidden="true" />
        {summary.total === 1 ? "1 recado sem resposta" : `${summary.total} recados sem resposta`}
      </p>
      <ul className="flex flex-wrap items-center gap-2">
        {summary.alerts.map((message) => (
          <li key={message.id}>
            <Link href={orderMessagesHref(message.orderId)} prefetch={false} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--link)] hover:underline">
              <MessageSquare size={14} aria-hidden="true" /> OS {message.number}
            </Link>
          </li>
        ))}
      </ul>
      <Link href={ALL_PENDING} prefetch={false} className="text-xs font-semibold text-[var(--link)] underline sm:ml-auto">Ver pendências</Link>
    </aside>
  );
}
