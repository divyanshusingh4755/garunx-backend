import mongoose, { Types } from "mongoose";
export declare function recordGatewayRefund(id: string, actorId: string, reason: string, domain: "booking" | "research"): Promise<mongoose.Document<unknown, {}, {
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: Types.ObjectId | null;
        action?: string | null;
    } | null;
}, {
    id: string;
}, {
    versionKey: false;
}> & Omit<{
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: Types.ObjectId | null;
        action?: string | null;
    } | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}>;
//# sourceMappingURL=payment-incident-resolution.service.d.ts.map