export declare function captureId(orderId: string, payment: {
    order_id: string;
    cf_payment_id: string | number;
}): string;
export declare function terminalWithoutCapture(orderStatus: string, attempts: {
    payment_status: string;
}[]): boolean;
export declare function verifyIncidentEvidence(incident: {
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    currency?: string | null;
}, action: "APPLY_PAYMENT" | "RECORD_GATEWAY_REFUND"): Promise<{
    payment: import("./cashfree.service.js").CashfreePaymentAttempt;
    order: any;
    refundIds: string[];
    onlyRefundedCapture: boolean;
}>;
//# sourceMappingURL=payment-incident-evidence.d.ts.map