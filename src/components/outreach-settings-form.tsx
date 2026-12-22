"use client";

import { useState, useTransition } from "react";
import { CAMPAIGNS, type OutreachSettings } from "@/lib/domain/outreach";
import { saveOutreachSettings } from "@/server/outreach-actions";
import { Button, Feedback } from "./ui";

/** Campanha do mês e limites de envio, iguais para todas as vendedoras. */
export function OutreachSettingsForm({ settings }: { settings: OutreachSettings }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const field = "h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm";
  return (
    <form
      action={(formData) => start(async () => setResult(await saveOutreachSettings(formData)))}
      className="grid grid-cols-2 items-end gap-3 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 lg:grid-cols-4 xl:grid-cols-[1.1fr_2fr_1.1fr_.7fr_.7fr_.9fr_auto]"
    >
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Campanha do mês
        <select name="campaign" defaultValue={settings.campaign} className={field}>
          {Object.entries(CAMPAIGNS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)] col-span-2 xl:col-span-1">Detalhe da promoção (opcional)
        <input name="promo" defaultValue={settings.promo} maxLength={160} placeholder="Ex.: armação + lentes com 20% de desconto" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Loja na mensagem
        <input name="store_label" defaultValue={settings.store_label} maxLength={40} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Ideal por dia
        <input name="daily_ideal" type="number" min={1} max={19} defaultValue={settings.daily_ideal} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Máximo por dia
        <input name="daily_max" type="number" min={1} max={19} defaultValue={settings.daily_max} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Compra recente desde
        <input name="recent_year" type="number" min={2020} max={2100} defaultValue={settings.recent_year} className={field} />
      </label>
      <input type="hidden" name="gap_seconds" value={settings.gap_seconds} />
      <Button type="submit" disabled={pending} className="col-span-2 min-h-11 lg:col-span-1">{pending ? "Salvando..." : "Salvar"}</Button>
      {result ? <div className="col-span-full"><Feedback error={result.ok ? null : result.message} message={result.ok ? result.message : null} /></div> : null}
    </form>
  );
}
