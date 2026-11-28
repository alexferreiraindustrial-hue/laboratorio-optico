"use server";
import { requireProfile } from "./session";

export type ScanRecord = {
  id: string;
  created_at: string;
  user_name: string | null;
  order_id: string | null;
  action: string;
  result: "ok" | "repetido" | "confere" | "corrigida" | "recusado";
  title: string | null;
  client: string | null;
  detail: string | null;
};

/** Grava um bipe no cupom do turno (silencioso: se falhar, o PDV segue funcionando). */
export async function recordScan(input: Omit<ScanRecord, "id" | "created_at" | "user_name">): Promise<void> {
  const { supabase, profile } = await requireProfile();
  await supabase.from("pdv_scans").insert({
    user_name: profile.full_name?.slice(0, 80) ?? null,
    order_id: input.order_id,
    action: input.action.slice(0, 40),
    result: input.result,
    title: input.title?.slice(0, 80) ?? null,
    client: input.client?.slice(0, 200) ?? null,
    detail: input.detail?.slice(0, 500) ?? null,
  });
}

/** Bipes de um dia (padrão: hoje no horário de Brasília), de todas as pessoas. */
export async function loadScans(day?: string): Promise<{ ready: boolean; scans: ScanRecord[] }> {
  const { supabase } = await requireProfile();
  const date = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const from = new Date(`${date}T00:00:00-03:00`);
  const to = new Date(from.getTime() + 24 * 3600 * 1000);
  const { data, error } = await supabase
    .from("pdv_scans")
    .select("id,created_at,user_name,order_id,action,result,title,client,detail")
    .gte("created_at", from.toISOString())
    .lt("created_at", to.toISOString())
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return { ready: false, scans: [] };
  return { ready: true, scans: (data ?? []) as ScanRecord[] };
}
