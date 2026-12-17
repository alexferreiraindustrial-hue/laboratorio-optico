"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ASSISTANCE_KINDS, NEEDS_LENSES, validateAssistance, type AssistanceKind } from "@/lib/domain/assistance";
import { createManagerAssistance } from "@/server/assistance-actions";
import { Button, Feedback } from "./ui";

const field = "mt-1.5 min-h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-base font-normal text-[var(--ink)] sm:text-sm outline-none focus:border-[var(--focus)] focus:ring-2 focus:ring-[var(--focus)]/20";
const label = "text-sm font-medium text-[var(--ink)]";
const option = (on: boolean) => `min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-medium ${on ? "border-[var(--focus)] bg-[var(--accent-soft)] text-[var(--link)]" : "border-[var(--line)] text-[var(--muted)] hover:bg-[var(--background)]"}`;

/** Lançamento da assistência: abre quando a gestora é escolhida como responsável. Não pede prazo. */
export function ManagerAssistance({ sellerId, sellerField }: { sellerId: string; sellerField: React.ReactNode }) {
  const [kind, setKind] = useState<AssistanceKind | "">("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [clientName, setClientName] = useState("");
  const [needsLenses, setNeedsLenses] = useState(true);
  const [medical, setMedical] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; message: string } | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);

  function choose(value: AssistanceKind) {
    setKind(value);
    setNeedsLenses(NEEDS_LENSES.includes(value));
    setError(null);
  }
  function again() {
    setKind(""); setDescription(""); setReference(""); setClientName(""); setNeedsLenses(true); setMedical(false); setError(null); setSaved(null);
  }

  if (saved) return (
    <section role="status" className="mx-auto grid w-full max-w-4xl gap-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6">
      <CheckCircle2 size={36} className="text-[var(--ok)]" />
      <div><h2 className="text-xl font-bold">Assistência registrada</h2><p className="mt-1 text-sm text-[var(--muted)]">{saved.message}</p></div>
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={again}>Lançar outra assistência</Button><Button asChild variant="secondary"><Link href={`/laboratorio/${saved.id}`}>Abrir a OS</Link></Button></div>
    </section>
  );

  return (
    <form className="mx-auto w-full max-w-4xl overflow-hidden rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]" onSubmit={(event) => {
      event.preventDefault();
      if (busy.current) return;
      const input = { sellerId, kind, description, clientName, reference, needsLenses, medical };
      const invalid = validateAssistance(input);
      if (invalid) return setError(invalid);
      busy.current = true;
      setError(null);
      start(async () => {
        try {
          const result = await createManagerAssistance(input);
          if (result.ok && result.id) setSaved({ id: result.id, message: result.message ?? "" });
          else setError(result.message ?? "Não foi possível registrar.");
        } catch { setError("Não foi possível confirmar. Consulte a lista de assistências antes de repetir."); }
        finally { busy.current = false; }
      });
    }}>
      <fieldset disabled={pending} className="grid gap-4 p-4 disabled:opacity-70 sm:p-5">
        <legend className="sr-only">Lançar assistência</legend>
        {sellerField}
        <div role="group" aria-label="Tipo de assistência">
          <p className={label}>Qual é a assistência?</p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(Object.keys(ASSISTANCE_KINDS) as AssistanceKind[]).map((key) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => choose(key)} className={option(kind === key)}>{ASSISTANCE_KINDS[key]}</button>)}
          </div>
        </div>
        {kind ? <>
          <label className={label}>{kind === "outro" ? "Escreva qual é a assistência" : "Detalhes"}{kind === "outro" ? null : <span className="ml-1 text-xs font-normal text-[var(--muted)]">(opcional)</span>}
            <textarea rows={2} maxLength={450} value={description} onChange={(event) => setDescription(event.target.value)} className={`${field} py-2.5`} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Número da OS <span className="text-xs font-normal text-[var(--muted)]">(se tiver)</span><input value={reference} maxLength={80} autoComplete="off" onChange={(event) => setReference(event.target.value)} className={field} /></label>
            <label className={label}>Cliente <span className="text-xs font-normal text-[var(--muted)]">(vazio: usa o da OS)</span><input value={clientName} maxLength={200} autoComplete="off" onChange={(event) => setClientName(event.target.value)} className={field} /></label>
          </div>
          <div role="group" aria-label="Para onde vai" className="grid gap-1.5 sm:grid-cols-2">
            <button type="button" aria-pressed={needsLenses} onClick={() => setNeedsLenses(true)} className={option(needsLenses)}>Precisa de lente nova</button>
            <button type="button" aria-pressed={!needsLenses} onClick={() => setNeedsLenses(false)} className={option(!needsLenses)}>Vai direto para a montagem</button>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={medical} onChange={(event) => setMedical(event.target.checked)} />Precisa passar pelo médico antes de entregar</label>
        </> : null}
        <Feedback error={error} />
      </fieldset>
      <footer className="flex flex-col gap-3 border-t border-[var(--line)] bg-[var(--background)] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p className="text-xs text-[var(--muted)]">Assistência não tem prazo: mostra o tempo que está no laboratório.</p>
        <Button type="submit" className="min-h-12 px-6" disabled={pending || !kind}>{pending ? "Salvando…" : "Registrar assistência"}</Button>
      </footer>
    </form>
  );
}
