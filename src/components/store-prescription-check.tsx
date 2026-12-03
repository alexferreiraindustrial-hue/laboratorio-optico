import type { LensSpec } from "@/lib/types";
import { comparePrescription } from "@/lib/domain/prescription-comparison";
import type { SupplierOrderData } from "@/lib/domain/supplier-orders";

export function StorePrescriptionCheck({spec, supplier}: {spec: LensSpec; supplier?: SupplierOrderData}) {
  const snapshot = supplier?.available ? supplier.snapshots[0] : undefined;
  const rows = comparePrescription(spec, snapshot?.data);
  const differences = rows.filter(row => row.status === "different").length;
  const compared = rows.filter(row => row.status !== "missing").length;
  const missing = rows.length - compared;
  const lenses = [snapshot?.data.prescription.OD?.lens_description, snapshot?.data.prescription.OE?.lens_description]
    .filter((value, index, values) => value && values.indexOf(value) === index).join(" / ");
  if (!rows.length && !spec.lens_name && !lenses) return null;

  return (
    <section className="mt-4 rounded-xl border border-[var(--line)] p-3 sm:p-4" aria-label="Conferência da receita">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Conferência interna da receita <span className="font-normal text-[var(--muted)]">· opcional</span></h2>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${differences ? "bg-[var(--warning-soft)] text-[var(--warning)]" : "bg-[var(--surface)] text-[var(--muted)]"}`}>
          {differences ? `Diferença detectada · ${differences}` : compared ? missing ? "Conferência parcial" : "Grau e medidas conferidos" : "Aguardando dados para comparar"}
        </span>
      </div>
      <details className="mt-2" open={differences > 0}>
        <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium">Ver dados da loja e do laboratório</summary>
        {rows.length > 0 && <table className="w-full text-left text-xs sm:text-sm">
          <thead><tr className="border-b border-[var(--line)]"><th scope="col" className="py-2">Campo</th><th scope="col">Loja</th><th scope="col">Laboratório</th><th scope="col">Resultado</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.label} className={row.status === "different" ? "bg-[var(--warning-soft)] text-[var(--warning)]" : ""}>
            <th scope="row" className="py-2 font-medium">{row.label}</th>
            <td>{row.store || "—"}</td><td>{row.laboratory || "—"}</td>
            <td>{row.status === "different" ? "Diferença" : row.status === "match" ? "Igual" : "Sem comparação"}</td>
          </tr>)}</tbody>
        </table>}
        {(spec.lens_name || lenses) && <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 sm:text-sm">
          <div><dt className="font-medium">Lente da loja</dt><dd>{spec.lens_name || "—"}</dd></div>
          <div><dt className="font-medium">Lente no pedido</dt><dd>{lenses || "—"}</dd></div>
        </dl>}
        {snapshot && spec.lens_kind === "pronta" && rows.some(row => row.status === "missing" && row.store && !row.laboratory) && <p className="mt-2 text-xs text-[var(--muted)]">Confira a referência da lente pronta quando o grau do pedido não estiver identificado.</p>}
        {snapshot && <p className="mt-2 text-xs text-[var(--muted)]">Consulta do fornecedor em {new Date(snapshot.collected_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}.</p>}
      </details>
    </section>
  );
}
