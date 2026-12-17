"use client";
// Código da OS: código de barras para bipar e número para copiar.
import { ClipboardCopy, ListPlus, ListX, Printer } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Barcode } from "./barcode";
import { labelQueue, useLabelQueue } from "./label-queue";

export function OrderCodeCard({ id, number }: { id: string; number: string }) {
  const queued = useLabelQueue().includes(id);
  async function copy() {
    try { await navigator.clipboard.writeText(number); toast.success("Número da OS copiado."); }
    catch { toast.error("Não foi possível copiar."); }
  }
  return (
    <section className="oc-card" aria-label="Código da OS">
      <div className="oc-code">
        <Barcode value={number} height={46} module={2} />
        <div className="oc-number">
          <span>Nº da OS</span>
          <b className="font-mono">{number}</b>
          <button type="button" onClick={copy} className="ocm-trigger"><ClipboardCopy size={15} />Copiar</button>
        </div>
      </div>
      <div className="oc-actions">
        <Link href={`/laboratorio/etiquetas?ids=${id}`} className="ocm-trigger"><Printer size={15} />Imprimir etiqueta</Link>
        {queued
          ? <button type="button" className="ocm-trigger" onClick={() => { labelQueue.remove([id]); toast.success("Tirada da lista de etiquetas."); }}><ListX size={15} />Tirar da lista</button>
          : <button type="button" className="ocm-trigger" onClick={() => { labelQueue.add([id]); toast.success("Na lista de etiquetas para imprimir depois."); }}><ListPlus size={15} />Pôr na lista de etiquetas</button>}
      </div>
    </section>
  );
}
