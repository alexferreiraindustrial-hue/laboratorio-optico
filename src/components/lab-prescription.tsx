import { frameDetails } from "@/lib/domain/frame-details";
import { sameSupplierOrder, type SupplierOrderData, type SupplierSnapshot } from "@/lib/domain/supplier-orders";
import type { LensSpec } from "@/lib/types";

/** Colunas do grau, na ordem em que o laboratório escreve. A chave é o início do source_id do fornecedor. */
const COLUMNS: { key: string; label: string }[] = [
  { key: "longeEsferico", label: "Esférico" },
  { key: "longeCilindrico", label: "Cilíndrico" },
  { key: "longeEixo", label: "Eixo" },
  { key: "adicao", label: "Adição" },
  { key: "dnp", label: "DNP" },
  { key: "altura", label: "Altura" },
];

type Eye = "OD" | "OE";
const value = (snapshot: SupplierSnapshot, eye: Eye, key: string) =>
  snapshot.prescription[eye]?.fields.find((field) => field.source_id === `${key}${eye}`)?.value?.trim() || "";

/**
 * Grau da OS: vem do laboratório (consulta da automação Essilor/ZEISS).
 * Sem consulta, mostra o grau digitado na OS, marcado como "informado na OS".
 * Só leitura: não altera a OS nem a receita guardada.
 */
export function LabPrescription({ supplier, spec, laboratory }: { supplier?: SupplierOrderData; spec: LensSpec; laboratory: string }) {
  const latest = supplier?.available ? supplier.snapshots[0] : undefined;
  const grade = latest && supplier?.snapshots.find(({data}) => sameSupplierOrder(latest.data, data)
    && (["OD", "OE"] as const).some((eye) => COLUMNS.some(({key}) => value(data, eye, key))));
  const snap = grade?.data;
  const hasLab = Boolean(snap);
  const manual = [spec.od_sphere, spec.od_cylinder, spec.od_axis, spec.oe_sphere, spec.oe_cylinder, spec.oe_axis, spec.addition, spec.od_addition, spec.oe_addition].some(Boolean);
  const frame = frameDetails(supplier, spec);
  const manualMeasures = [spec.od_dnp, spec.oe_dnp, spec.od_height, spec.oe_height].some(Boolean);
  const lens = snap ? snap.prescription.OD?.lens_description || snap.prescription.OE?.lens_description : null;
  const when = grade ? new Date(grade.collected_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <section className="lg-rx" aria-label="Grau das lentes e medidas do aro">
      <header className="lg-rx-head">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icones/lentes.png" alt="" width={34} height={34} />
          <div>
            <h2 className="text-[15px] font-bold leading-tight">Grau das lentes</h2>
            <p className="text-xs text-[var(--muted)]">
              {hasLab ? `Informado pelo laboratório · ${laboratory}${when ? ` · ${when}` : ""}` : manual ? "Informado na OS" : "Aparece aqui quando a automação buscar no laboratório"}
            </p>
          </div>
        </div>
        {hasLab ? <span className="lg-rx-tag">Laboratório</span> : manual ? <span className="lg-rx-tag" data-manual>OS</span> : null}
      </header>
      {hasLab && snap ? (
        <>
          <div className="lg-rx-table" role="table">
            <div role="row" className="lg-rx-row lg-rx-th"><span role="columnheader" />{COLUMNS.map((col) => <span role="columnheader" key={col.key}>{col.label}</span>)}</div>
            {(["OD", "OE"] as const).map((eye) => (
              <div role="row" key={eye} className="lg-rx-row">
                <span role="rowheader" className="lg-rx-eye">{eye}</span>
                {COLUMNS.map((col) => <span role="cell" key={col.key}>{value(snap, eye, col.key) || "—"}</span>)}
              </div>
            ))}
          </div>
        </>
      ) : manual ? (
        <div className="lg-rx-table" role="table" style={{ ["--rx-cols" as string]: manualMeasures ? 6 : 4 }}>
          <div role="row" className="lg-rx-row lg-rx-th"><span role="columnheader" /><span role="columnheader">Esférico</span><span role="columnheader">Cilíndrico</span><span role="columnheader">Eixo</span><span role="columnheader">Adição</span>{manualMeasures ? <><span role="columnheader">DNP</span><span role="columnheader">Altura</span></> : null}</div>
          <div role="row" className="lg-rx-row"><span role="rowheader" className="lg-rx-eye">OD</span><span role="cell">{spec.od_sphere || "—"}</span><span role="cell">{spec.od_cylinder || "—"}</span><span role="cell">{spec.od_axis || "—"}</span><span role="cell">{spec.od_addition || spec.addition || "—"}</span>{manualMeasures ? <><span role="cell">{spec.od_dnp || "—"}</span><span role="cell">{spec.od_height || "—"}</span></> : null}</div>
          <div role="row" className="lg-rx-row"><span role="rowheader" className="lg-rx-eye">OE</span><span role="cell">{spec.oe_sphere || "—"}</span><span role="cell">{spec.oe_cylinder || "—"}</span><span role="cell">{spec.oe_axis || "—"}</span><span role="cell">{spec.oe_addition || spec.addition || "—"}</span>{manualMeasures ? <><span role="cell">{spec.oe_dnp || "—"}</span><span role="cell">{spec.oe_height || "—"}</span></> : null}</div>
        </div>
      ) : null}
      {lens ? <p className="lg-rx-lens">{lens}</p> : null}
      <div className="lg-rx-frame">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icones/armacao.png" alt="" width={34} height={34} />
          <div>
            <h3 className="text-sm font-bold leading-tight">Medidas do aro</h3>
            <p className="text-xs text-[var(--muted)]">{frame ? [frame.measures.length ? (frame.source === "laboratorio" ? "Informadas pelo laboratório" : "Informadas na OS") : "Sem medidas", frame.material, frame.shape].filter(Boolean).join(" · ") : "Ainda não informadas"}</p>
          </div>
        </div>
        {frame?.measures.length ? <dl>{frame.measures.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl> : null}
      </div>
      {spec.frame || spec.lens_notes ? <p className="lg-rx-lens">{[spec.frame && `Armação: ${spec.frame}`, spec.lens_notes].filter(Boolean).join(" · ")}</p> : null}
    </section>
  );
}
