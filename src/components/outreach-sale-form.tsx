"use client";

import { useState, useTransition } from "react";
import { SALE_LABEL, money, parseMoney, type SaleKind } from "@/lib/domain/outreach-board";
import { cn } from "@/lib/utils";
import { SERIES } from "./outreach-visuals";
import { Button } from "./ui";

/** Aparece dentro do cartão do cliente quando a vendedora toca em "Comprou". */
export function SaleForm({ name, usual, onSave, onSkip, onCancel }: {
  name: string; usual: number | null; onSave: (kind: SaleKind, amount: number) => Promise<void>; onSkip: (() => void) | null; onCancel: () => void;
}) {
  const [kind, setKind] = useState<SaleKind>("otica");
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  const amount = parseMoney(value);
  const rise = amount && usual ? Math.round((amount / usual - 1) * 100) : null;
  return (
    <form onSubmit={(event) => { event.preventDefault(); if (amount) start(() => onSave(kind, amount)); }} className="mt-3 flex flex-col gap-3 rounded-lg border border-[var(--ok)]/40 bg-[var(--ok-soft)] p-3">
      <p className="text-sm font-semibold">Quanto {name} comprou?</p>
      <div className="flex flex-wrap items-center gap-2">
        {(["otica", "joia"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)} className={cn("inline-flex min-h-11 items-center gap-2 rounded-xl border bg-[var(--surface)] px-4 text-sm font-semibold", kind === key ? "border-[var(--ink)] ring-1 ring-[var(--ink)]" : "border-[var(--line)] text-[var(--muted)]")}>
            <i aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[key] }} />{SALE_LABEL[key]}
          </button>
        ))}
        <label className="flex min-h-11 min-w-40 flex-1 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm">R$
          <input autoFocus aria-label="Valor da venda" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} placeholder="0,00" className="tabular w-full bg-transparent text-base font-semibold outline-none" />
        </label>
      </div>
      <p className="text-xs text-[var(--muted)]">
        {usual ? <>Costumava gastar {money(usual)}.{rise !== null ? <b className="text-[var(--ink)]"> {rise >= 0 ? `Agora foi ${rise}% a mais.` : `Agora foi ${Math.abs(rise)}% a menos.`}</b> : null} </> : null}
        O sistema guarda o valor, o tipo e o dia. Não guarda de qual cliente foi.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!amount || pending}>{pending ? "Salvando..." : "Registrar venda"}</Button>
        {onSkip ? <Button type="button" variant="secondary" disabled={pending} onClick={onSkip}>Marcar sem valor</Button> : null}
        <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  );
}
