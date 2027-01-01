export declare const UNPAID_PAYMENT_STATUSES: readonly ["PENDING", "PROCESSING", "FAILED"];
export declare const FINAL_ORDER_STATUSES: readonly ["EXPIRED", "TERMINATED"];
export declare const PAYMENT_RECHECK_MS = 60000;
export declare const PAYMENT_RECONCILIATION_MS: number;
export declare const ORDER_CREATION_GRACE_MS: number;
export declare function isUnpaid(status: string): boolean;
export declare function canConfirmPayment(bookingStatus: string, paymentStatus: string): boolean;
export declare function isTerminalOrder(status: string): boolean;
export declare function sameAmount(expected: number, amount: number): boolean;
export declare function reconcileDecision(orderStatus: string, successfulPayment: boolean): "EXPIRE" | "WAIT" | "CONFIRM_OR_REVIEW";
//# sourceMappingURL=payment-reconciliation.policy.d.ts.map