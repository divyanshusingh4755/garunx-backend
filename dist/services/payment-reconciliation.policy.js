// Keep gateway decisions independent of Mongoose so they can be regression tested.
export const UNPAID_PAYMENT_STATUSES = ["PENDING", "PROCESSING", "FAILED"];
export const FINAL_ORDER_STATUSES = ["EXPIRED", "TERMINATED"];
export const PAYMENT_RECHECK_MS = 60_000;
export const PAYMENT_RECONCILIATION_MS = 5 * 60_000;
export const ORDER_CREATION_GRACE_MS = 2 * 60_000;
export function isUnpaid(status) {
    return UNPAID_PAYMENT_STATUSES.includes(status);
}
export function canConfirmPayment(bookingStatus, paymentStatus) {
    return bookingStatus === "PENDING_PAYMENT" && isUnpaid(paymentStatus);
}
export function isTerminalOrder(status) {
    return FINAL_ORDER_STATUSES.includes(status);
}
export function sameAmount(expected, amount) {
    return (Number.isFinite(expected) &&
        Number.isFinite(amount) &&
        amount > 0 &&
        Math.round(expected * 100) === Math.round(amount * 100) &&
        Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6);
}
export function reconcileDecision(orderStatus, successfulPayment) {
    if (successfulPayment)
        return "CONFIRM_OR_REVIEW";
    if (isTerminalOrder(orderStatus))
        return "EXPIRE";
    // Paid without a successful transaction, active, termination requested or
    // unknown: do not expire/release funds on incomplete evidence.
    return "WAIT";
}
//# sourceMappingURL=payment-reconciliation.policy.js.map