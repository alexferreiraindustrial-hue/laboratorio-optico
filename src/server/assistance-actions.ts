"use server";

import { revalidatePath } from "next/cache";
import { validateAssistance, type ManagerAssistanceInput } from "@/lib/domain/assistance";
import { PENDING_LABORATORY } from "@/lib/domain/laboratories";
import { can } from "@/lib/domain/permissions";
import { resolveLaboratory } from "./laboratory-resolution";
import { actionError, requireProfile } from "./session";

export async function createManagerAssistance(input: ManagerAssistanceInput): Promise<{ ok: boolean; message?: string; id?: string }> {
  const { supabase, role } = await requireProfile();
  if (!can(role, "orders.write")) return { ok: false, message: "Sem permissão para lançar assistência." };
  const invalid = validateAssistance(input);
  if (invalid) return { ok: false, message: invalid };
  // Só vale quando não há OS original; com ela, o banco reaproveita o laboratório.
  const laboratory = await resolveLaboratory(supabase, PENDING_LABORATORY);
  if (!laboratory.id) return { ok: false, message: laboratory.error };
  const { data, error } = await supabase.rpc("create_manager_assistance", {
    p_seller_id: input.sellerId, p_kind: input.kind, p_description: input.description, p_client_name: input.clientName,
    p_reference: input.reference, p_laboratory_id: laboratory.id, p_needs_lenses: input.needsLenses, p_medical_required: input.medical,
  });
  if (error) return { ok: false, message: actionError(error, "Não foi possível registrar a assistência.") ?? undefined };
  for (const path of ["/assistencia", "/laboratorio", "/dashboard", "/lentes", "/montagem", "/inicio"]) revalidatePath(path);
  return { ok: true, id: data.id as string, message: `OS ${data.number} · ${data.client_name}${data.assistance_origin_order_id ? " · ligada à OS original" : ""}` };
}
