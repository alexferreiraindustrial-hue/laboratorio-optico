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

  // Sem nada digitado na loja não há o que comparar: o grau do laboratório já está na tabela acima.
  if (!spec.lens_name && !rows.some(row => row.store)) return null;

  return (
    <section aria-label="Conferência da receita">
      <details className="lg-more" open={differences > 0}>
        <summary>Comparar receita da loja com a do laboratório
          <span className={`ml-auto rounded-full px-2.5 py-1 text-xs font-semibold ${differences ? "bg-[var(--warning-soft)] text-[var(--warning)]" : "text-[var(--muted)]"}`}>
            {differences ? `${differences} diferença${differences > 1 ? "s" : ""}` : compared ? missing ? "Parcial" : "Tudo igual" : "Falta o laboratório"}
          </span>
        </summary>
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
