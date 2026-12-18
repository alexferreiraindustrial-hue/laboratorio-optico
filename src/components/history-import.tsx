"use client";

import { useState, useTransition } from "react";
import { checkRow, chunks, type HistoryRow } from "@/lib/domain/supplier-history";
import { importHistory } from "@/server/supplier-history";
import { Feedback } from "./ui";

/** Importa o arquivo do histórico em lotes de 300. Pode repetir: o mesmo pedido é atualizado, não duplicado. */
export function HistoryImport() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function read(file: File | undefined) {
    setError(null); setMessage(null); setRows([]);
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const list: HistoryRow[] = Array.isArray(parsed) ? parsed : parsed.rows;
      if (!Array.isArray(list) || !list.length) throw new Error("O arquivo não tem pedidos.");
      const bad = list.map((row, i) => [i, checkRow(row)] as const).find(([, problem]) => problem);
      if (bad) throw new Error(`Linha ${bad[0] + 1}: ${bad[1]}.`);
      setRows(list);
      setMessage(`${list.length} pedidos prontos para importar.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Arquivo inválido.");
    }
  }

  function send() {
    start(async () => {
      let done = 0;
      for (const part of chunks(rows, 100)) {
        const result = await importHistory(part);
        if (!result.ok) { setError(`${result.message} Importados até aqui: ${done}.`); return; }
        done += result.count ?? part.length;
        setMessage(`Importando… ${done} de ${rows.length}`);
      }
      setMessage(`Pronto: ${done} pedidos no histórico.`);
      setRows([]);
    });
  }

  return (
    <div className="grid gap-3 pt-2 text-sm">
      <p className="text-[var(--muted)]">Arquivo .json gerado na coleta dos portais. Repetir a importação não duplica pedidos.</p>
      <input type="file" accept="application/json,.json" aria-label="Arquivo do histórico" onChange={(e) => read(e.target.files?.[0])} disabled={pending} />
      {rows.length > 0 && <button type="button" onClick={send} disabled={pending} className="min-h-11 w-fit rounded-lg bg-[var(--accent)] px-5 font-semibold text-white disabled:opacity-60">{pending ? "Importando…" : `Importar ${rows.length} pedidos`}</button>}
      <Feedback error={error} message={message} />
    </div>
  );
}
