// Stable names for monitoring; do not rename without migrating stored history.
export const BACKGROUND_JOBS = {
    paymentExpiry: { name: "booking-payment-expiry", intervalMs: 60_000 },
    researchPaymentReconciliation: { name: "research-payment-reconciliation", intervalMs: 300_000 },
    paymentReconciliation: { name: "booking-payment-reconciliation", intervalMs: 300_000 },
    postPaymentFollowup: { name: "booking-post-payment-followup", intervalMs: 300_000 },
    bookingExceptions: { name: "booking-lifecycle-exceptions", intervalMs: 60_000 },
    cartExpiry: { name: "cart-checkout-expiry", intervalMs: 60_000 },
    pastDueBooking: { name: "booking-past-due", intervalMs: 60_000 },
    assignmentTimeout: { name: "booking-assignment-timeout", intervalMs: 60_000 },
    autoAssignment: { name: "booking-auto-assignment", intervalMs: 60_000 },
    bookingReminder: { name: "booking-reminder", intervalMs: 600_000 },
    notificationRecovery: { name: "notification-delivery-recovery", intervalMs: 60_000 },
    paymentReminder: { name: "payment-expiry-reminder", intervalMs: 600_000 },
};
export const WORKER_NAMES = [
    "outbox",
    "notification-email",
    "notification-push",
    "notification-chat-push",
];
//# sourceMappingURL=job-definitions.js.map