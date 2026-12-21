"use client";

import { useState } from "react";
import { addTotals, money, percent, plural, projection, type SheetTotals } from "@/lib/domain/outreach-board";

export type SimulatorItem = { id: string; name: string; totals: SheetTotals | null; reached: number; bought: number; open: number };

/** Quanto entra e quanto sobe se os clientes que não compram desde o ano recente voltarem. */
export function OutreachSimulator({ items, recentYear, teamLabel }: { items: SimulatorItem[]; recentYear: number; teamLabel?: string }) {
  const [selected, setSelected] = useState("");
  const [rate, setRate] = useState(10);
  const scope = selected ? items.filter((item) => item.id === selected) : items;
  const totals = addTotals(scope.map((item) => item.totals));
  if (!totals) return <p className="text-sm text-[var(--muted)]">A projeção aparece quando a planilha for carregada de novo, já com as contas de {recentYear}.</p>;

  const reached = scope.reduce((sum, item) => sum + Number(item.reached), 0);
  const bought = scope.reduce((sum, item) => sum + Number(item.bought), 0);
  const open = scope.reduce((sum, item) => sum + Number(item.open), 0);
  const average = totals.potential_customers ? totals.potential_total / totals.potential_customers : 0;
  const result = projection(totals, rate);
  const whole = totals.recent_total + result.extra || 1;

  return (
    <div className="flex flex-col gap-4">
      {teamLabel ? (
        <select aria-label="De quem é a projeção" value={selected} onChange={(event) => setSelected(event.target.value)} className="min-h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold sm:self-start">
          <option value="">{teamLabel}</option>
          {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      ) : null}

      <label className="block text-sm">
        <span>De cada 100 clientes que não compram desde {recentYear - 1} ou antes, <b className="tabular text-base">{rate}</b> {rate === 1 ? "volta" : "voltam"} a comprar</span>
        <input type="range" min={1} max={50} value={rate} onChange={(event) => setRate(Number(event.target.value))} className="mt-2 block h-8 w-full accent-[var(--accent)]" />
      </label>

      <div>
        <p className="flex flex-wrap items-baseline gap-x-3">
          <b className="tabular text-3xl font-semibold tracking-tight">+ {money(result.extra)}</b>
          {result.rise !== null ? <span className="text-sm font-bold text-[var(--ok)]">sobe {result.rise}% sobre as compras de {recentYear}</span> : <span className="text-sm text-[var(--muted)]">sem compras de {recentYear} na planilha para comparar</span>}
        </p>
        <p className="mt-1 text-sm text-[var(--muted)]">{plural(result.customers, "cliente", "clientes")} de volta, gastando o que costumavam: {money(average)} em média.</p>
      </div>

      <div>
        <div className="flex h-5 gap-0.5" role="img" aria-label={`Compras de ${recentYear}: ${money(totals.recent_total)}. Com os clientes de volta: mais ${money(result.extra)}.`}>
          <i className="block rounded-l bg-[var(--ok)]" style={{ width: `${(totals.recent_total / whole) * 100}%` }} title={`Compras de ${recentYear}: ${money(totals.recent_total)}`} />
          <i className="block flex-1 rounded-r" style={{ background: "repeating-linear-gradient(135deg, var(--accent) 0 5px, color-mix(in srgb, var(--accent) 55%, var(--surface)) 5px 10px)" }} title={`Clientes de volta: ${money(result.extra)}`} />
        </div>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-2.5 rounded-sm bg-[var(--ok)]" />Compras de {recentYear}: {money(totals.recent_total)}</span>
          <span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" />Projeção: {money(result.extra)}</span>
        </p>
      </div>

      <ul className="flex flex-col gap-1.5 border-t border-[var(--line)] pt-3 text-sm">
        <li>Até agora: {reached ? <><b>{bought} de {reached}</b> avisados compraram ({percent(bought, reached)}%).</> : "ninguém foi avisado neste período."}</li>
        {open ? <li>Se {open === 1 ? "o cliente que já respondeu comprar" : `os ${open} que já responderam comprarem`} como antes: <b>{money(open * average)}</b>.</li> : null}
        <li className="text-xs text-[var(--muted)]">É uma estimativa: usa a média de gasto por ano de compra da planilha. Não é venda garantida.</li>
      </ul>
    </div>
  );
}
