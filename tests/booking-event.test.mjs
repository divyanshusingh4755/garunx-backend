// Tests the real event handler with isolated notification and beneficiary mocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
const calls = [],
  external = [];
globalThis.__bookingNotification = async (p) => {
  calls.push(p);
  return { created: true };
};
globalThis.__bookingExternal = async (...p) => {
  external.push(p);
};
const sources = {
  mongoose:
    'export const Types={ObjectId:{isValid:v=>typeof v==="string" && /^[0-9a-f]{24}$/.test(v)}};',
  "../services/notification.service.js":
    "export const NotificationService={createFromTemplate:(p)=>globalThis.__bookingNotification(p)};",
  "../services/booking-email.service.js":
    "export const BookingEmailService={queueBeneficiary:(...p)=>globalThis.__bookingExternal(...p)};",
  "../types/rbac.js": 'export const Role={USER:"USER",COORDINATOR:"COORDINATOR",ADMIN:"ADMIN"};',
};
const hook = registerHooks({
  resolve(s, c, n) {
    if (s in sources)
      return { url: "data:text/javascript," + encodeURIComponent(sources[s]), shortCircuit: true };
    if (s === "./domain-events.js") return n("./domain-events.ts", c);
    return n(s, c);
  },
});
const { NotificationEventHandler } = await import("../src/events/notification-event.handler.ts");
hook.deregister();
const ids = {
  bookingId: "0123456789abcdef01234567",
  userId: "1123456789abcdef01234567",
  coordinatorId: "2123456789abcdef01234567",
};
const base = { ...ids, bookingReference: "GX-01", scheduledAt: "2027-01-01T00:00:00Z" };
async function handle(eventType, payload = base) {
  calls.length = 0;
  external.length = 0;
  return NotificationEventHandler.handle({
    eventId: "event-1",
    aggregateId: ids.bookingId,
    eventType,
    payload,
  });
}
test("confirmation preserves one customer notification and optional external job; null date accepted", async () => {
  await handle("BOOKING.CONFIRMED", { ...base, scheduledAt: null });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].templateCode, "BOOKING_CONFIRMED");
  assert.equal(calls[0].variables.scheduledAt, "To be scheduled");
  assert.equal(calls[0].dedupeKey, "OUTBOX-event-1-USER-" + ids.userId);
  assert.equal(external[0][2], "confirmed");
});
test("assigned event sends distinct coordinator and customer notifications", async () => {
  await handle("BOOKING.ASSIGNED");
  assert.deepEqual(
    calls.map((x) => x.templateCode),
    ["BOOKING_ASSIGNED", "COORDINATOR_BOOKING_ASSIGNED"],
  );
  assert.equal(calls[1].recipientId, ids.coordinatorId);
  assert.notEqual(calls[0].dedupeKey, calls[1].dedupeKey);
});
test("start event requests email, payment success does not duplicate confirmation", async () => {
  await handle("BOOKING.STARTED");
  assert.equal(calls[0].channels.email, true);
  await handle("PAYMENT.SUCCESS");
  assert.equal(calls.length, 0);
});
test("cancel and reschedule preserve both internal recipients and queue one beneficiary job", async () => {
  for (const [type, kind] of [
    ["BOOKING.CANCELLED", "cancelled"],
    ["BOOKING.RESCHEDULED", "rescheduled"],
  ]) {
    await handle(type, { ...base, reason: "Test change" });
    assert.equal(calls.length, 2);
    assert.equal(external.length, 1);
    assert.equal(external[0][2], kind);
  }
});
