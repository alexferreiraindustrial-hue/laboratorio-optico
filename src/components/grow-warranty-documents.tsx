"use client";

import Link from "next/link";
import { useId, useState } from "react";

const grow = "https://grownopticalpedidos.essilorluxottica.com";
const action = "inline-flex min-h-11 items-center rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--link)] hover:bg-[var(--background)]";

export function GrowWarrantyDocuments({ supplierId, assistanceHref, localInvoiceNumber }: { supplierId: string; assistanceHref: string; localInvoiceNumber?: string }) {
  const kindGroup = useId();
  const [kind, setKind] = useState<"Garantia" | "Devolução" | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  const robotLink = kind && localInvoiceNumber && /^\d{1,20}$/.test(supplierId) && /^\d{1,20}$/.test(localInvoiceNumber)
    ? "http://127.0.0.1:61788/grow#" + new URLSearchParams({
        supplierId, invoiceNumber: localInvoiceNumber, kind: kind === "Garantia" ? "garantia" : "devolucao",
      })
    : null;

  async function copyId() {
    try {
      await navigator.clipboard.writeText(supplierId);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <details className="lg-more w-full">
      <summary className={`${action} cursor-pointer`}>Abrir garantia</summary>
      <div className="mt-3 grid gap-3 rounded-xl border border-[var(--line)] p-3">
        <p className="font-semibold">Documentos da Grow</p>
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="mb-1 text-xs font-medium text-[var(--muted)]">Tipo de espelho</legend>
          {(["Garantia", "Devolução"] as const).map((option) => (
            <label key={option} className={action}>
              <input type="radio" name={kindGroup} className="mr-2" checked={kind === option} onChange={() => setKind(option)} />
              {option}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <p>ID do pedido Grow: <code className="select-all font-semibold">{supplierId}</code></p>
          <button type="button" onClick={copyId} className={action}>Copiar ID</button>
          <span role="status" className="text-xs text-[var(--muted)]">{copy === "copied" ? "ID copiado." : copy === "failed" ? "Selecione o ID acima para copiar." : ""}</span>
        </div>
        <ol className="grid list-decimal gap-2 pl-5 text-xs text-[var(--muted)]">
          <li>Na nota fiscal, escolha <strong>ID Pedido</strong>, cole o ID e clique em <strong>Pesquisar</strong>.</li>
          <li>No espelho, pesquise pelo mesmo <strong>ID</strong>, escolha <strong>{kind ?? "Garantia ou Devolução"}</strong> e confira os dados antes de clicar em <strong>Gerar Espelho</strong>.</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <a className={action} href={`${grow}/nfe`} target="_blank" rel="noopener noreferrer">Nota fiscal na Grow ↗</a>
          <a className={action} href={`${grow}/espelhos`} target="_blank" rel="noopener noreferrer">Espelho na Grow ↗</a>
        </div>
        {robotLink && <a className={`${action} w-fit`} href={robotLink} target="_blank" rel="noopener noreferrer">Abrir PDFs no robô deste PC ↗</a>}
        <p className="text-xs text-[var(--muted)]">Os atalhos abrem a Grow; não baixam arquivos nem registram solicitações pelo Lab Gold.</p>
        <Link href={assistanceHref} className="w-fit text-[var(--link)] underline">Continuar para a assistência no Lab Gold</Link>
      </div>
    </details>
  );
}
