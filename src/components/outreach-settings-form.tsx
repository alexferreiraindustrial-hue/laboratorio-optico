"use client";

import { useState, useTransition } from "react";
import { CAMPAIGNS, type OutreachSettings } from "@/lib/domain/outreach";
import { saveOutreachSettings } from "@/server/outreach-actions";
import { Button, Feedback } from "./ui";

/** Campanha do mês e limites de envio, iguais para todas as vendedoras. */
export function OutreachSettingsForm({ settings }: { settings: OutreachSettings }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const field = "h-10 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 text-sm";
  return (
    <form
      action={(formData) => start(async () => setResult(await saveOutreachSettings(formData)))}
      className="grid gap-3 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4 sm:grid-cols-2 lg:grid-cols-7"
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)] lg:col-span-1">Campanha do mês
        <select name="campaign" defaultValue={settings.campaign} className={field}>
          {Object.entries(CAMPAIGNS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)] sm:col-span-2 lg:col-span-2">Detalhe da promoção (opcional)
        <input name="promo" defaultValue={settings.promo} maxLength={160} placeholder="Ex.: armação + lentes com 20% de desconto" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Nome da loja na mensagem
        <input name="store_label" defaultValue={settings.store_label} maxLength={40} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Mensagens por dia: ideal
        <input name="daily_ideal" type="number" min={1} max={19} defaultValue={settings.daily_ideal} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Máximo (até 19)
        <input name="daily_max" type="number" min={1} max={19} defaultValue={settings.daily_max} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Compra recente a partir de
        <input name="recent_year" type="number" min={2020} max={2100} defaultValue={settings.recent_year} className={field} />
      </label>
      <input type="hidden" name="gap_seconds" value={settings.gap_seconds} />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-7">
        <Button type="submit" disabled={pending}>{pending ? "Salvando..." : "Salvar campanha"}</Button>
        {result ? <Feedback error={result.ok ? null : result.message} message={result.ok ? result.message : null} /> : null}
      </div>
    </form>
  );
}
