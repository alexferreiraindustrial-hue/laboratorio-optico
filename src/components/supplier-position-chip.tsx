export function SupplierPositionChip({position}: {position?: {stage: string | null; collectedAt: string}}) {
  if (!position) return null;
  return (
    <span className="supplier-position-chip" title={`Última consulta em ${new Date(position.collectedAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}`}>
      {position.stage?.trim() ? `Fornecedor · ${position.stage}` : "Fornecedor consultado"}
    </span>
  );
}
