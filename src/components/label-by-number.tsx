"use client";
// Etiquetas só das OS cujo número foi digitado, colado ou bipado: sem procurar na lista.
import { Printer, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { parseLabelNumbers } from "@/lib/domain/label-numbers";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { parseScanCode } from "@/lib/domain/scan";
import { createClient } from "@/lib/supabase/client";
import { Button } from "./ui";
import { useAutoScan } from "./use-auto-scan";

type Row = { id: string; number: string; external_order_id: string | null; client_name: string };

export function LabelByNumber() {
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [waiting, setWaiting] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  async function find(raw: string) {
    const scanned = parseScanCode(raw);
    const numbers = scanned?.id ? [] : parseLabelNumbers(raw);
    if (!scanned?.id && !numbers.length) { setMessage("Número de OS inválido."); return; }
    const query = createClient().from("orders_enriched_all").select("id,number,external_order_id,client_name").neq("status", "cancelado");
    const list = numbers.map((number) => `"${number}"`).join(",");
    const { data, error } = await (scanned?.id ? query.eq("id", scanned.id) : query.or(`number.in.(${list}),external_order_id.in.(${list})`)).limit(400);
    if (error) { setMessage("Não foi possível consultar. Tente de novo."); setText((current) => current || raw); return; }
    const found = (data ?? []) as Row[];
    const order = scanned?.id ? found : numbers.flatMap((number) => found.filter((row) => row.number === number || row.external_order_id === number));
    const missing = numbers.filter((number) => !found.some((row) => row.number === number || row.external_order_id === number));
    setRows((current) => { const ids = new Set(current.map((row) => row.id)); return [...current, ...order.filter((row) => !ids.has(row.id) && ids.add(row.id))]; });
    setMessage(missing.length ? `Não encontrada: ${missing.join(", ")}` : !found.length ? "OS não encontrada." : null);
  }
  function add(raw: string) {
    const value = raw.trim();
    if (!value) return;
    setText("");
    setWaiting((count) => count + 1);
    queue.current = queue.current.then(() => find(value)).catch(() => setMessage("Não foi possível consultar. Tente de novo.")).finally(() => setWaiting((count) => count - 1));
    field.current?.focus();
  }
  const autoScan = useAutoScan(add);

  return (
    <section className="grid gap-3 rounded-2xl bg-[var(--surface)] p-4 shadow-[0_0_0_1px_var(--line)]" aria-label="Imprimir pelos números">
      <form className="grid gap-1.5" onSubmit={(event) => { event.preventDefault(); add(text); }}>
        <label htmlFor="label-numbers" className="text-sm font-semibold">Imprimir só estas OS</label>
        <div className="flex gap-2">
          <input ref={field} id="label-numbers" autoFocus autoComplete="off" value={text} onChange={(event) => { setText(event.target.value); autoScan(event.target); }} placeholder="Digite, cole ou bipe os números: 489022, 489136…" className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3" />
          <Button type="submit" variant="secondary" disabled={!text.trim()}>Adicionar</Button>
        </div>
      </form>
      {message ? <p role="status" className="text-sm font-medium text-[var(--danger)]">{message}</p> : null}
      {rows.length ? <>
        <ul className="flex flex-wrap gap-2">{rows.map((row) => <li key={row.id} className="flex items-center gap-1 rounded-full bg-[var(--surface-secondary)] pl-3 text-sm"><b className="font-mono">{visibleOrderNumber(row)}</b><span className="max-w-44 truncate">{row.client_name}</span><button type="button" aria-label={`Tirar a OS ${visibleOrderNumber(row)}`} className="grid h-9 w-9 place-items-center" onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}><X size={15} /></button></li>)}</ul>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={waiting > 0} onClick={() => router.push(`/laboratorio/etiquetas?ids=${rows.slice(0, 200).map((row) => row.id).join(",")}`)}><Printer size={16} />Imprimir {rows.length} etiqueta{rows.length === 1 ? "" : "s"}</Button>
          <Button type="button" variant="secondary" onClick={() => { setRows([]); setMessage(null); field.current?.focus(); }}>Limpar</Button>
        </div>
      </> : null}
    </section>
  );
}
