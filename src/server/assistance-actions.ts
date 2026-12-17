"use server";

import { revalidatePath } from "next/cache";
import { validateAssistance, type AssistanceInput } from "@/lib/domain/assistance";
import { PENDING_LABORATORY } from "@/lib/domain/laboratories";
import { can } from "@/lib/domain/permissions";
import { resolveLaboratory } from "./laboratory-resolution";
import { actionError, requireProfile } from "./session";

export type AssistanceResult = {
  ok: boolean;
  message?: string;
  id?: string;
  /** O ID novo já está em outra OS: a tela oferece abrir ou marcar essa OS como assistência. */
  duplicate?: { id: string; number: string; clientName: string; canConvert: boolean };
};

type Registered = { duplicate: boolean; id: string; number: string; client_name: string; can_convert?: boolean; linked?: boolean };

export async function registerAssistance(input: AssistanceInput, convert = false): Promise<AssistanceResult> {
  const { supabase, role } = await requireProfile();
  if (!can(role, "orders.write")) return { ok: false, message: "Sem permissão para lançar assistência." };
  const invalid = validateAssistance(input);
  if (invalid) return { ok: false, message: invalid };
  // Só vale quando a OS antiga não está no sistema; com ela, o banco reaproveita o laboratório.
  const laboratory = await resolveLaboratory(supabase, PENDING_LABORATORY);
  if (!laboratory.id) return { ok: false, message: laboratory.error };
  const { data, error } = await supabase.rpc("register_assistance", {
    p_kind: input.kind, p_description: input.description, p_old_number: input.oldNumber, p_new_number: input.newNumber, p_client_name: input.clientName,
    p_laboratory_id: laboratory.id, p_needs_lenses: input.needsLenses, p_medical_required: input.medical, p_convert: convert === true,
  });
  if (error || !data) return { ok: false, message: actionError(error, "Não foi possível registrar a assistência.") ?? "Não foi possível registrar a assistência." };
  const row = data as Registered;
  if (row.duplicate) return { ok: false, message: `O ID ${row.number} já está na OS de ${row.client_name}.`, duplicate: { id: row.id, number: row.number, clientName: row.client_name, canConvert: Boolean(row.can_convert) } };
  for (const path of ["/assistencia", "/laboratorio", "/dashboard", "/lentes", "/montagem", "/inicio"]) revalidatePath(path);
  return { ok: true, id: row.id, message: `OS ${row.number} · ${row.client_name}${row.linked ? " · ligada à OS antiga" : ""}` };
}
