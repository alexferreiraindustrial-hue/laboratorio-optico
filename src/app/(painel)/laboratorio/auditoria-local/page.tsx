import { LocationAudit } from "@/components/location-audit";
import { requireProfile } from "@/server/session";

export const metadata = { title: "Auditoria por local" };

export default async function LocationAuditPage() {
  const { role } = await requireProfile();
  const canMarkOff = role === "admin" || role === "gestor";
  if (!canMarkOff && role !== "montador") return <p>Seu acesso não faz auditoria.</p>;
  return <LocationAudit canMarkOff={canMarkOff} />;
}
