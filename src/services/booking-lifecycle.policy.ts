// Configurable, bounded server-side booking timing defaults. No duration is
// persisted in the existing catalogue, so the slot is a conservative policy,
// not a claimed service duration.
function minutes(name: string, fallback: number, max: number) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback * 60_000;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max)
    throw new Error(`Invalid ${name}: expected 1..${max} minutes`);
  return value * 60_000;
}
export const bookingPolicy = {
  get responseMs() { return minutes("BOOKING_COORDINATOR_RESPONSE_MINUTES", 10, 1440); },
  get selectionMs() { return minutes("BOOKING_SELECTION_WINDOW_MINUTES", 120, 10080); },
  get slotMs() { return minutes("BOOKING_MINIMUM_SLOT_GAP_MINUTES", 60, 1440); },
  get arrivalLeadMs() { return minutes("BOOKING_ARRIVAL_LEAD_MINUTES", 60, 1440); },
  get noShowGraceMs() { return minutes("BOOKING_NO_SHOW_GRACE_MINUTES", 60, 1440); },
  get staleExecutionMs() { return minutes("BOOKING_STALE_EXECUTION_MINUTES", 1440, 10080); },
};
export function cappedDeadline(now: Date, scheduledAt: Date, windowMs: number) {
  const target = +scheduledAt;
  if (!Number.isFinite(target) || target <= +now) throw new Error("Booking schedule has passed");
  return new Date(Math.min(+now + windowMs, target));
}
export function overlapRange(scheduledAt: Date) {
  return { $gt: new Date(+scheduledAt - bookingPolicy.slotMs), $lt: new Date(+scheduledAt + bookingPolicy.slotMs) };
}
export const activeHandover = (value?: { status?: string }) =>
  ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"].includes(value?.status ?? "");
export function remainingRefundPaise(paid: number | undefined, refunded: number | undefined) {
  const p = Math.round((paid ?? NaN) * 100), r = Math.round((refunded ?? 0) * 100);
  if (!Number.isSafeInteger(p) || p <= 0 || !Number.isSafeInteger(r) || r < 0 || r > p)
    throw new Error("Invalid recorded payment balance; finance review required");
  return p - r;
}
export function canArrive(scheduledAt: Date | undefined, now: Date) {
  return !!scheduledAt && Number.isFinite(+scheduledAt) &&
    +now >= +scheduledAt - bookingPolicy.arrivalLeadMs &&
    +now <= +scheduledAt + bookingPolicy.noShowGraceMs;
}
