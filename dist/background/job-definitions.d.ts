export declare const BACKGROUND_JOBS: {
    readonly paymentExpiry: {
        readonly name: "booking-payment-expiry";
        readonly intervalMs: 60000;
    };
    readonly researchPaymentReconciliation: {
        readonly name: "research-payment-reconciliation";
        readonly intervalMs: 300000;
    };
    readonly paymentReconciliation: {
        readonly name: "booking-payment-reconciliation";
        readonly intervalMs: 300000;
    };
    readonly postPaymentFollowup: {
        readonly name: "booking-post-payment-followup";
        readonly intervalMs: 300000;
    };
    readonly bookingExceptions: {
        readonly name: "booking-lifecycle-exceptions";
        readonly intervalMs: 60000;
    };
    readonly cartExpiry: {
        readonly name: "cart-checkout-expiry";
        readonly intervalMs: 60000;
    };
    readonly pastDueBooking: {
        readonly name: "booking-past-due";
        readonly intervalMs: 60000;
    };
    readonly assignmentTimeout: {
        readonly name: "booking-assignment-timeout";
        readonly intervalMs: 60000;
    };
    readonly autoAssignment: {
        readonly name: "booking-auto-assignment";
        readonly intervalMs: 60000;
    };
    readonly bookingReminder: {
        readonly name: "booking-reminder";
        readonly intervalMs: 600000;
    };
    readonly notificationRecovery: {
        readonly name: "notification-delivery-recovery";
        readonly intervalMs: 60000;
    };
    readonly paymentReminder: {
        readonly name: "payment-expiry-reminder";
        readonly intervalMs: 600000;
    };
};
export type JobDefinition = (typeof BACKGROUND_JOBS)[keyof typeof BACKGROUND_JOBS];
export declare const WORKER_NAMES: readonly ["outbox", "notification-email", "notification-push", "notification-chat-push"];
export type WorkerName = (typeof WORKER_NAMES)[number];
//# sourceMappingURL=job-definitions.d.ts.map