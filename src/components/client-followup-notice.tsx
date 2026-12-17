import Link from "next/link";
import { requireProfile } from "@/server/session";
export async function ClientFollowupNotice() {
  const { supabase, role } = await requireProfile();
  if (!["admin", "gestor"].includes(role)) return null;
  const { count, error } = await supabase
    .from("client_delivery_followups")
    .select("id", { count: "exact", head: true })
    .is("contacted_at", null)
    .lte("followup_due_at", new Date().toISOString());
  if (!error && !count) return null;
  return (
    <Link
      href="/pos-venda"
      className="flex items-center justify-between gap-3 border-t border-[var(--line)] px-5 py-3 text-[13px] hover:bg-[var(--background)]"
    >
      <span>{error ? "Pós-venda · atualização indisponível" : `${count} cliente(s) para o contato de cinco dias`}</span>
      <span className="shrink-0 font-medium text-[var(--link)]">Ver pós-venda</span>
    </Link>
  );
}
