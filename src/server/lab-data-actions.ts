"use server";
// Dados do laboratório na OS: médico digitado e nome trocado pelo do laboratório (com aprovação).
import { revalidatePath } from "next/cache";
import { actionError, requireProfile } from "./session";

export async function saveOrderDoctor(orderId: string, doctor: string): Promise<{ ok: boolean; message?: string }> {
  const { supabase } = await requireProfile();
  const { error } = await supabase.rpc("set_order_doctor", { p_order_id: orderId, p_doctor: doctor.slice(0, 120) });
  if (error) return { ok: false, message: actionError(error, "Não foi possível salvar o médico.") ?? "Não foi possível salvar o médico." };
  revalidatePath(`/laboratorio/${orderId}`);
  return { ok: true };
}

export async function applyLabClientName(orderId: string): Promise<{ ok: boolean; message?: string }> {
  const { supabase } = await requireProfile();
  const { error } = await supabase.rpc("use_lab_client_name", { p_order_id: orderId });
  if (error) return { ok: false, message: actionError(error, "Não foi possível trocar o nome.") ?? "Não foi possível trocar o nome." };
  for (const path of [`/laboratorio/${orderId}`, "/laboratorio", "/lentes", "/montagem", "/entrega"]) revalidatePath(path);
  return { ok: true };
}
