import { beforeEach, expect, it, vi } from "vitest";
import { loadPendingMessageAlerts } from "./message-alerts";
const mock = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("./session", () => ({ getSession: mock.session }));

beforeEach(() => mock.session.mockReset());

function stub(role: string, active = true, failed = false) {
  const query = { select: vi.fn(), in: vi.fn(), is: vi.fn(), order: vi.fn(), limit: vi.fn() };
  query.select.mockReturnValue(query);
  query.in.mockReturnValue(query);
  query.is.mockReturnValue(query);
  query.order.mockReturnValue(query);
  query.limit.mockResolvedValue({ error: failed ? { message: "erro" } : null, count: 4, data: [
    { id: "msg", order_id: "os", created_at: "2026-12-18T12:00:00Z", body: "texto interno que não sai no aviso", os: { number: "SIM-1", external_order_id: null } },
  ] });
  const from = vi.fn().mockReturnValue(query);
  mock.session.mockResolvedValue({ user: { id: "ficticio" }, profile: { active, role }, supabase: { from } });
  return { from, query };
}

it("does not expose pending messages to profiles without reply permission", async () => {
  const { from } = stub("estoquista");
  expect(await loadPendingMessageAlerts()).toBeNull();
  expect(from).not.toHaveBeenCalled();
});
it("fails closed for inactive users and unavailable queries", async () => {
  stub("gestor", false);
  expect(await loadPendingMessageAlerts()).toBeNull();
  stub("gestor", true, true);
  expect(await loadPendingMessageAlerts()).toBeNull();
});
it("keeps viewed-but-unanswered messages, ignores audit-off orders and sends no message body", async () => {
  const { from, query } = stub("gestor");
  expect(await loadPendingMessageAlerts()).toEqual({ total: 4, alerts: [
    { id: "msg", orderId: "os", number: "SIM-1", createdAt: "2026-12-18T12:00:00Z" },
  ] });
  expect(from).toHaveBeenCalledWith("order_messages");
  expect(query.in).toHaveBeenCalledWith("status", ["novo", "visualizado"]);
  expect(query.is).toHaveBeenCalledWith("os.audit_off_at", null);
  expect(query.select.mock.calls[0]?.[0]).not.toContain("body");
});
