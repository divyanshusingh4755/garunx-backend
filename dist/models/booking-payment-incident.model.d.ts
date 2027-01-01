import { Schema } from "mongoose";
export declare const BookingPaymentIncident: import("mongoose").Model<{
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
}, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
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
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, Schema<any, import("mongoose").Model<any, any, any, any, any, any, any>, {}, {}, {}, {}, {
    versionKey: false;
}, {
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
}, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "versionKey"> & {
    versionKey: false;
}> & Omit<{
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, unknown, {
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>, {
    _id: string;
    status: "RESOLVED" | "OPEN";
    reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    bookingId?: import("mongoose").Types.ObjectId | null;
    currency?: string | null;
    firstSeenAt?: NativeDate | null;
    lastSeenAt?: NativeDate | null;
    researchRequestId?: import("mongoose").Types.ObjectId | null;
    resolution?: {
        providerRefundIds: string[];
        reason?: string | null;
        resolvedAt?: NativeDate | null;
        actorId?: import("mongoose").Types.ObjectId | null;
        action?: string | null;
    } | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>;
//# sourceMappingURL=booking-payment-incident.model.d.ts.map