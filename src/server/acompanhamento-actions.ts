"use server";
// Etiqueta "Em acompanhamento" da OS. Só muda a etiqueta; status e dados da OS ficam como estão.
import { revalidatePath } from "next/cache";
import { validateFollowup, FOLLOWUP_LABEL, type FollowupReason } from "@/lib/domain/acompanhamento";
import type { ActionResult } from "@/lib/types";
import { requireProfile } from "./session";

const ROLES = ["admin", "gestor", "montador", "estoquista"];
const PATHS = ["/laboratorio", "/lentes", "/montagem", "/assistencia"];

function refresh(id: string) {
  for (const path of PATHS) revalidatePath(path);
  revalidatePath(`/laboratorio/${id}`);
}

export async function setOrderFollowup(id: string, reason: string, note: string): Promise<ActionResult> {
  const { supabase, role } = await requireProfile();
  if (!ROLES.includes(role)) return { ok: false, message: "Seu acesso não altera o acompanhamento." };
  const invalid = validateFollowup(reason, note);
  if (invalid) return { ok: false, message: invalid };
  const { error } = await supabase.rpc("set_order_followup", { p_order_id: id, p_reason: reason, p_note: note.trim() || null });
  if (error) {
    if (/set_order_followup|function .* does not exist|schema cache/i.test(error.message)) return { ok: false, message: "Falta instalar o acompanhamento no banco (SQL da etiqueta)." };
    return { ok: false, message: error.message };
  }
  refresh(id);
  return { ok: true, message: `Em acompanhamento · ${FOLLOWUP_LABEL[reason as FollowupReason]}` };
}

export async function clearOrderFollowup(id: string, note = ""): Promise<ActionResult> {
  const { supabase, role } = await requireProfile();
  if (!ROLES.includes(role)) return { ok: false, message: "Seu acesso não altera o acompanhamento." };
  const { error } = await supabase.rpc("clear_order_followup", { p_order_id: id, p_note: note.trim() || null });
  if (error) return { ok: false, message: error.message };
  refresh(id);
  return { ok: true, message: "Acompanhamento encerrado." };
}
