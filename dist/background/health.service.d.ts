export declare function getCronHealth(now?: number): Promise<{
    name: "booking-payment-expiry" | "research-payment-reconciliation" | "booking-payment-reconciliation" | "booking-post-payment-followup" | "booking-lifecycle-exceptions" | "cart-checkout-expiry" | "booking-past-due" | "booking-assignment-timeout" | "booking-auto-assignment" | "booking-reminder" | "notification-delivery-recovery" | "payment-expiry-reminder";
    intervalMs: 300000 | 60000 | 600000;
    health: string;
    lastStatus: string | null;
    lastStartedAt: NativeDate | null;
    lastFinishedAt: NativeDate | null;
    lastSuccessAt: NativeDate | null;
    lastHeartbeatAt: NativeDate | null;
    lastErrorCode: string | null;
    runCount: number;
    successCount: number;
    failureCount: number;
    recentRuns: never[] | import("mongoose").Types.DocumentArray<{
        status?: "FAILED" | "SUCCESS" | "PARTIAL_FAILURE" | null;
        errorCode?: string | null;
        startedAt?: NativeDate | null;
        finishedAt?: NativeDate | null;
        durationMs?: number | null;
        counts?: any;
    }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
        status?: "FAILED" | "SUCCESS" | "PARTIAL_FAILURE" | null;
        errorCode?: string | null;
        startedAt?: NativeDate | null;
        finishedAt?: NativeDate | null;
        durationMs?: number | null;
        counts?: any;
    }, {}, {}> & {
        status?: "FAILED" | "SUCCESS" | "PARTIAL_FAILURE" | null;
        errorCode?: string | null;
        startedAt?: NativeDate | null;
        finishedAt?: NativeDate | null;
        durationMs?: number | null;
        counts?: any;
    }>;
}[]>;
export declare function getBackgroundHealth(): Promise<{
    checkedAt: Date;
    cron: {
        name: "booking-payment-expiry" | "research-payment-reconciliation" | "booking-payment-reconciliation" | "booking-post-payment-followup" | "booking-lifecycle-exceptions" | "cart-checkout-expiry" | "booking-past-due" | "booking-assignment-timeout" | "booking-auto-assignment" | "booking-reminder" | "notification-delivery-recovery" | "payment-expiry-reminder";
        intervalMs: 300000 | 60000 | 600000;
        health: string;
        lastStatus: string | null;
        lastStartedAt: NativeDate | null;
        lastFinishedAt: NativeDate | null;
        lastSuccessAt: NativeDate | null;
        lastHeartbeatAt: NativeDate | null;
        lastErrorCode: string | null;
        runCount: number;
        successCount: number;
        failureCount: number;
        recentRuns: never[] | import("mongoose").Types.DocumentArray<{
            status?: "FAILED" | "SUCCESS" | "PARTIAL_FAILURE" | null;
            errorCode?: string | null;
            startedAt?: NativeDate | null;
            finishedAt?: NativeDate | null;
            durationMs?: number | null;
            counts?: any;
        }, import("mongoose").Types.Subdocument<import("bson").ObjectId, unknown, {
            status?: "FAILED" | "SUCCESS" | "PARTIAL_FAILURE" | null;
            errorCode?: string | null;
            startedAt?: NativeDate | null;
            finishedAt?: NativeDate | null;
            durationMs?: number | null;
            counts?: any;
        }, {}, {}> & {
            status?: "FAILED" | "SUCCESS" | "PARTIAL_FAILURE" | null;
            errorCode?: string | null;
            startedAt?: NativeDate | null;
            finishedAt?: NativeDate | null;
            durationMs?: number | null;
            counts?: any;
        }>;
    }[];
    workers: {
        name: "notification-email" | "notification-push" | "notification-chat-push" | "outbox";
        health: string;
        instances: {
            state: string | null | undefined;
            heartbeatAt: NativeDate | null | undefined;
            lastCycleAt: NativeDate | null | undefined;
            lastCompletedAt: NativeDate | null | undefined;
            lastFailedAt: NativeDate | null | undefined;
            lastErrorCode: string | null | undefined;
            completedCount: number | null | undefined;
            failedCount: number | null | undefined;
        }[];
    }[];
    outbox: {
        pendingOrRetryable: number;
        exhaustedOrFinalAttempt: number;
    };
}>;
//# sourceMappingURL=health.service.d.ts.map