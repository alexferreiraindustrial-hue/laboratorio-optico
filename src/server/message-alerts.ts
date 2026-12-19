"use server";

import { can } from "@/lib/domain/permissions";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { getSession } from "./session";

export type PendingMessageAlert = { id: string; orderId: string; number: string; createdAt: string };
export type PendingMessageSummary = { total: number; alerts: PendingMessageAlert[] };

type PendingRow = {
  id: string;
  order_id: string;
  created_at: string;
  os: { number: string; external_order_id: string | null } | null;
};

/** Read only. Never marks a message as seen, never sends a reply, and never returns message bodies. */
export async function loadPendingMessageAlerts(): Promise<PendingMessageSummary | null> {
  const { user, profile, supabase } = await getSession();
  if (!user || !profile?.active || !can(profile.role, "messages.reply")) return null;
  const result = await supabase.from("order_messages")
    .select("id, order_id, created_at, os:service_orders!inner(number,external_order_id)", { count: "exact" })
    .in("status", ["novo", "visualizado"])
    .is("os.audit_off_at", null)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(3);
  if (result.error || result.count == null) return null;
  const alerts = ((result.data ?? []) as unknown as PendingRow[]).flatMap((row) =>
    row.os ? [{ id: row.id, orderId: row.order_id, number: visibleOrderNumber(row.os), createdAt: row.created_at }] : [],
  );
  return { total: result.count, alerts };
}
