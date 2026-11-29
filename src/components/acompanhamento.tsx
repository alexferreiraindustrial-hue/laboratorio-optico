"use client";
// Etiqueta "Em acompanhamento": marca rápida (1 toque no motivo) que aparece no app da vendedora.
import { Eye, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { FOLLOWUP_LABEL, FOLLOWUP_REASONS, followupLabel, validateFollowup, type FollowupReason } from "@/lib/domain/acompanhamento";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { clearOrderFollowup, setOrderFollowup } from "@/server/acompanhamento-actions";

export type FollowupState = { reason: string | null; note: string | null; since: string | null };

/** Selo pequeno para cartões e listas. */
export function FollowupChip({ reason }: { reason: string | null | undefined }) {
  const label = followupLabel(reason);
  if (!label) return null;
  return <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 align-middle text-[11px] font-semibold text-[var(--warning)]" title={`Em acompanhamento · ${label}`}><Eye size={11} aria-hidden />{label}</span>;
}

/** Janela para colocar, alterar ou tirar o acompanhamento. Se não receber o estado atual, lê do banco. */
export function FollowupDialog({ orderId, number, clientName, current, onClose }: { orderId: string; number: string; clientName: string; current?: FollowupState; onClose: () => void }) {
  const router = useRouter();
  const [state, setState] = useState<FollowupState | null>(current ?? null);
  const [reason, setReason] = useState<FollowupReason | "">((current?.reason as FollowupReason) ?? "");
  const [note, setNote] = useState(current?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (current) return;
    let alive = true;
    createClient().from("service_orders").select("followup_reason,followup_note,followup_since").eq("id", orderId).maybeSingle().then(({ data }) => {
      if (!alive) return;
      const next = { reason: (data?.followup_reason as string | null) ?? null, note: (data?.followup_note as string | null) ?? null, since: (data?.followup_since as string | null) ?? null };
      setState(next);
      setReason((next.reason as FollowupReason) ?? "");
      setNote(next.note ?? "");
    });
    return () => { alive = false; };
  }, [current, orderId]);

  useEffect(() => {
    const esc = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const tagged = Boolean(state?.reason);
  function save() {
    const invalid = validateFollowup(reason, note);
    if (invalid) return setError(invalid);
    start(async () => {
      setError(null);
      try {
        const result = await setOrderFollowup(orderId, reason, note);
        if (!result.ok) return setError(result.message ?? "Não foi possível salvar.");
        toast.success(`OS ${number}: ${result.message}`);
        onClose();
        router.refresh();
      } catch { setError("Não foi possível confirmar. Confira a conexão."); }
    });
  }
  function clear() {
    start(async () => {
      setError(null);
      try {
        const result = await clearOrderFollowup(orderId, note);
        if (!result.ok) return setError(result.message ?? "Não foi possível encerrar.");
        toast.success(`OS ${number}: acompanhamento encerrado.`);
        onClose();
        router.refresh();
      } catch { setError("Não foi possível confirmar. Confira a conexão."); }
    });
  }

  return createPortal(
    <div className="ocm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-labelledby={`acomp-${orderId}`} className="ocm-dialog" onSubmit={(event) => { event.preventDefault(); if (!pending) save(); }}>
        <div className="flex items-start gap-3">
          <span className="ocm-dialog-icon"><Eye size={20} /></span>
          <div className="min-w-0 flex-1">
            <h2 id={`acomp-${orderId}`} className="text-lg font-semibold">{tagged ? "Em acompanhamento" : "Colocar em acompanhamento"}</h2>
            <p className="text-sm text-[var(--muted)]"><span className="font-mono">{number}</span> · {clientName}</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-secondary)]"><X size={18} /></button>
        </div>
        <p className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm">A vendedora vê esta OS na aba <strong>Acompanhamento</strong> do app, com o motivo e a observação. O status da OS não muda.</p>
        {tagged && state?.since ? <p className="text-xs text-[var(--muted)]">Em acompanhamento desde {formatDateTime(state.since)}</p> : null}
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Motivo</legend>
          <div className="flex flex-wrap gap-2">
            {FOLLOWUP_REASONS.map((key) => (
              <button key={key} type="button" aria-pressed={reason === key} onClick={() => setReason(key)}
                className={`min-h-10 rounded-full border px-3 text-sm font-medium ${reason === key ? "border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]" : "border-[var(--line)] hover:bg-[var(--surface-secondary)]"}`}>
                {FOLLOWUP_LABEL[key]}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1 text-sm font-medium">Observação <span className="font-normal text-[var(--muted)]">{reason === "outro" ? "(obrigatória)" : "(opcional) · o que aconteceu, o que gerou o atraso"}</span>
          <textarea maxLength={500} rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: Lente voltou craquelada, garantia pedida à Essilor em 29/11" className="ocm-input py-2" />
        </label>
        {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          {tagged ? <button type="button" disabled={pending} onClick={clear} className="ocm-btn">Tirar do acompanhamento</button> : null}
          <button type="button" onClick={onClose} className="ocm-btn">Cancelar</button>
          <button type="submit" disabled={pending || !reason} className="ocm-btn is-primary">{pending ? "Salvando…" : tagged ? "Salvar" : "Colocar em acompanhamento"}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** Faixa na tela da OS: mostra o acompanhamento ou o botão para colocar. */
export function FollowupBanner({ orderId, number, clientName, state, editable }: { orderId: string; number: string; clientName: string; state: FollowupState; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const label = followupLabel(state.reason);
  return (
    <>
      {label ? (
        <div role="status" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--warning)] bg-[var(--warning-soft)] p-3">
          <Eye size={18} className="text-[var(--warning)]" aria-hidden />
          <p className="min-w-0 flex-1 text-sm"><b>Em acompanhamento · {label}</b>{state.note ? <> — {state.note}</> : null}{state.since ? <span className="block text-xs text-[var(--muted)]">desde {formatDateTime(state.since)} · aparece para a vendedora</span> : null}</p>
          {editable ? <button type="button" onClick={() => setOpen(true)} className="ocm-btn">Alterar</button> : null}
        </div>
      ) : editable ? (
        <button type="button" onClick={() => setOpen(true)} className="mb-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-dashed border-[var(--line)] px-3 text-sm text-[var(--muted)] hover:bg-[var(--surface-secondary)]"><Eye size={15} aria-hidden />Colocar em acompanhamento</button>
      ) : null}
      {open ? <FollowupDialog orderId={orderId} number={number} clientName={clientName} current={state} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
