import { MEDICAL_DRAWER_NOTE, type OrderOperations } from "@/lib/domain/operations";

export function MedicalReturnChip({order}: {order: OrderOperations & {status: string}}) {
  if (!order.medical_review_approved_at) return null;
  const inDrawer = order.status === "pronto" && order.medical_review_note?.endsWith(MEDICAL_DRAWER_NOTE);
  return (
    <span className="supplier-position-chip" title={`Retorno em ${new Date(order.medical_review_approved_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}`}>
      {inDrawer ? "Conferido pelo médico · gaveta do vendedor" : "Conferido pelo médico"}
    </span>
  );
}
