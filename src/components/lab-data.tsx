"use client";
// Dados do laboratório na OS: pedido, nota, médico e o que o laboratório registrou (sem valores).
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { dayLabel, prescriptionLine, PROVIDER_LABEL, type HistoryData, type HistoryRow } from "@/lib/domain/supplier-history";
import { labPersonName, sameName } from "@/lib/domain/lab-name";
import { saveOrderDoctor, applyLabClientName } from "@/server/lab-data-actions";
import { Button, Feedback, Input } from "./ui";

export type LabHistory = { provider: HistoryRow["provider"]; supplier_id: string; ordered_on: string; client_name: string | null; doctor: string | null; lenses: string; invoice_number: string | null; data: HistoryData | null };

export function LabData({ orderId, clientName, doctor, history, canEdit, canRename }: { orderId: string; clientName: string; doctor: string | null; history: LabHistory | null; canEdit: boolean; canRename: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(doctor ?? "");
  const [error, setError] = useState<string | null>(null);
  const labName = labPersonName(history?.client_name);
  const differentName = labName && !sameName(labName, clientName) ? labName : null;
  const run = (task: () => Promise<{ ok: boolean; message?: string }>, done: string) => start(async () => {
    const result = await task();
    if (!result.ok) { setError(result.message ?? "Não foi possível salvar."); return; }
    setError(null); toast.success(done); router.refresh();
  });
  const od = prescriptionLine(history?.data?.receita?.OD);
  const oe = prescriptionLine(history?.data?.receita?.OE);
  return (
    <div className="grid gap-3 text-sm">
      {differentName ? <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--warning-soft)] px-3 py-2.5 text-[var(--warning)]">
        <p className="min-w-0 flex-1">No laboratório o nome está <b>{differentName}</b>.</p>
        {canRename ? <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => { if (window.confirm(`Trocar "${clientName}" por "${differentName}"?`)) run(() => applyLabClientName(orderId), "Nome trocado."); }}>Usar este nome</Button> : null}
      </div> : null}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); run(() => saveOrderDoctor(orderId, value), "Médico salvo."); }}>
        <label className="grid min-w-0 flex-1 gap-1"><span className="font-medium">Médico da receita</span>
          <Input value={value} maxLength={120} disabled={!canEdit || pending} onChange={(event) => setValue(event.target.value)} placeholder="Nome do médico" /></label>
        {canEdit ? <Button type="submit" variant="secondary" disabled={pending || value.trim() === (doctor ?? "")}>Salvar</Button> : null}
      </form>
      {history ? <div className="grid gap-1 rounded-xl bg-[var(--background)] px-3 py-2.5">
        <p className="font-medium">{PROVIDER_LABEL[history.provider]} · pedido {history.supplier_id} de {dayLabel(history.ordered_on)}{history.invoice_number ? ` · nota ${history.invoice_number}` : ""}</p>
        {history.lenses ? <p>{history.lenses}</p> : null}
        {od ? <p>OD {od}</p> : null}
        {oe ? <p>OE {oe}</p> : null}
        {history.data?.faturamento ? <p className="text-[var(--muted)]">Faturado em {history.data.faturamento}</p> : null}
      </div> : null}
      <Feedback error={error} />
    </div>
  );
}
