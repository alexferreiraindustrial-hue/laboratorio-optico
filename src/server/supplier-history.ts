"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/domain/permissions";
import { checkRow, parseSearch, type HistoryRow } from "@/lib/domain/supplier-history";
import { actionError, requireProfile } from "./session";

export type HistoryHit = HistoryRow & { id: string; current?: { id: string; number: string; status: string } | null };

/** Busca no histórico por OS, pedido do fornecedor, nota ou cliente. */
export async function searchHistory(raw: string): Promise<{ rows: HistoryHit[]; error?: string; missing?: boolean }> {
  const { supabase } = await requireProfile();
  const query = parseSearch(raw);
  if (!query) return { rows: [] };
  const cols = "id,provider,supplier_id,os_number,account,ordered_on,client_name,doctor,lenses,invoice_number,data";
  let request = supabase.from("supplier_history").select(cols).order("ordered_on", { ascending: false }).limit(40);
  if (query.numeric) {
    const { number: n, digits: d } = query;
    // OS pode ter letras no portal (OE485923, 1019R): acha pela parte numérica.
    request = request.or(`os_number.eq.${n},${d.length >= 4 ? `os_number.ilike.*${d}*,` : ""}supplier_id.eq.${d},invoice_number.ilike.${n}*,invoice_number.ilike.${d}*`);
  } else {
    const safe = query.text.replace(/[%_,()*]/g, " ").trim();
    request = request.ilike("client_name", `%${safe}%`);
  }
  const { data, error } = await request;
  if (error) {
    const missing = /supplier_history/.test(error.message) && /does not exist|schema cache/i.test(error.message);
    return { rows: [], missing, error: missing ? undefined : "Não foi possível buscar no histórico." };
  }
  const digits = query.numeric ? query.digits : "";
  // A OS exata vem primeiro; as que só contêm o número vêm depois.
  const rows = ((data ?? []) as HistoryHit[]).sort((a, b) => Number((b.os_number ?? "").replace(/\D/g, "") === digits) - Number((a.os_number ?? "").replace(/\D/g, "") === digits));
  const numbers = [...new Set(rows.map((row) => row.os_number).filter(Boolean))] as string[];
  if (numbers.length) {
    const current = await supabase.from("service_orders").select("id,number,status").in("number", numbers);
    const byNumber = new Map((current.data ?? []).map((order) => [order.number as string, order]));
    for (const row of rows) row.current = row.os_number ? (byNumber.get(row.os_number) as HistoryHit["current"]) ?? null : null;
  }
  return { rows };
}

/** Recebe um lote do arquivo de importação. Só administrador ou gestor. */
export async function importHistory(rows: HistoryRow[]): Promise<{ ok: boolean; count?: number; message?: string }> {
  const { supabase, role } = await requireProfile();
  if (!can(role, "settings.write")) return { ok: false, message: "Só o administrador ou a gestão importa o histórico." };
  if (!Array.isArray(rows) || !rows.length || rows.length > 300) return { ok: false, message: "Lote inválido." };
  for (const row of rows) {
    const problem = checkRow(row);
    if (problem) return { ok: false, message: `Pedido ${row?.supplier_id ?? "?"}: ${problem}.` };
  }
  const { data, error } = await supabase.rpc("import_supplier_history", { p_rows: rows });
  if (error) return { ok: false, message: actionError(error, "Não foi possível importar.") ?? "Não foi possível importar." };
  revalidatePath("/assistencia/historico");
  return { ok: true, count: data as number };
}
