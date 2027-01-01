export declare const bookingPolicy: {
    readonly responseMs: number;
    readonly selectionMs: number;
    readonly slotMs: number;
    readonly arrivalLeadMs: number;
    readonly noShowGraceMs: number;
    readonly staleExecutionMs: number;
};
export declare function cappedDeadline(now: Date, scheduledAt: Date, windowMs: number): Date;
export declare function overlapRange(scheduledAt: Date): {
    $gt: Date;
    $lt: Date;
};
export declare const activeHandover: (value?: {
    status?: string;
}) => boolean;
export declare function remainingRefundPaise(paid: number | undefined, refunded: number | undefined): number;
export declare function canArrive(scheduledAt: Date | undefined, now: Date): boolean;
//# sourceMappingURL=booking-lifecycle.policy.d.ts.map