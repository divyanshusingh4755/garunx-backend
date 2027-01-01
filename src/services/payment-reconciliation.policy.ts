// Keep gateway decisions independent of Mongoose so they can be regression tested.
export const UNPAID_PAYMENT_STATUSES = ["PENDING", "PROCESSING", "FAILED"] as const;
export const FINAL_ORDER_STATUSES = ["EXPIRED", "TERMINATED"] as const;
export const PAYMENT_RECHECK_MS = 60_000;
export const PAYMENT_RECONCILIATION_MS = 5 * 60_000;
export const ORDER_CREATION_GRACE_MS = 2 * 60_000;

export function isUnpaid(status: string) {
  return (UNPAID_PAYMENT_STATUSES as readonly string[]).includes(status);
}
export function canConfirmPayment(bookingStatus: string, paymentStatus: string) {
  return bookingStatus === "PENDING_PAYMENT" && isUnpaid(paymentStatus);
}
export function isTerminalOrder(status: string) {
  return (FINAL_ORDER_STATUSES as readonly string[]).includes(status);
}
export function sameAmount(expected: number, amount: number) {
  return (
    Number.isFinite(expected) &&
    Number.isFinite(amount) &&
    amount > 0 &&
    Math.round(expected * 100) === Math.round(amount * 100) &&
    Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6
  );
}
export function reconcileDecision(orderStatus: string, successfulPayment: boolean) {
  if (successfulPayment) return "CONFIRM_OR_REVIEW" as const;
  if (isTerminalOrder(orderStatus)) return "EXPIRE" as const;
  // Paid without a successful transaction, active, termination requested or
  // unknown: do not expire/release funds on incomplete evidence.
  return "WAIT" as const;
}
