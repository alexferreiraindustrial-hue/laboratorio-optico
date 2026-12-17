import { Truck } from "lucide-react";
import { positionProgress, type SupplierPosition } from "@/lib/domain/lens-progress";

const consulted = (position: SupplierPosition) => `Última consulta em ${new Date(position.collectedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;

/** Etiqueta curta da posição da lente no laboratório externo. */
export function SupplierPositionChip({ position }: { position?: SupplierPosition }) {
  const progress = positionProgress(position);
  if (!position || !progress) return null;
  return (
    <span className="supplier-position-chip" data-transit={progress.transit || undefined} title={consulted(position)}>
      {progress.transit ? <><Truck size={13} aria-hidden="true" />Em percurso</> : <>{progress.label}{progress.percent != null ? ` · ${progress.percent}%` : ""}</>}
    </span>
  );
}

/** Barra com a porcentagem da lente, pela etapa que o próprio laboratório registra. */
export function LensProgressBar({ position }: { position?: SupplierPosition }) {
  const progress = positionProgress(position);
  if (!position || !progress) return null;
  return (
    <span className="lens-progress" data-transit={progress.transit || undefined} title={consulted(position)}>
      <span className="lens-progress-label">
        {progress.transit ? <Truck size={14} aria-hidden="true" /> : null}
        <span className="truncate">{progress.transit ? "Em percurso para cá" : progress.label}</span>
        {progress.percent != null ? <b className="tabular">{progress.percent}%</b> : null}
      </span>
      {progress.percent != null ? <span className="lens-progress-track" aria-hidden="true"><span style={{ width: `${progress.percent}%` }} /></span> : null}
    </span>
  );
}
