import { Schema } from "mongoose";
export declare const BookingResolution: import("mongoose").Model<{
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
}, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
}, {
    id: string;
}, {
    versionKey: false;
}> & Omit<{
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, Schema<any, import("mongoose").Model<any, any, any, any, any, any, any>, {}, {}, {}, {}, {
    versionKey: false;
}, {
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
}, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "versionKey"> & {
    versionKey: false;
}> & Omit<{
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, unknown, {
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>, {
    _id: string;
    status: "RESOLVED" | "PENDING_FUNDS";
    reason: string;
    bookingId: import("mongoose").Types.ObjectId;
    actorId: import("mongoose").Types.ObjectId;
    action: string;
    fingerprint: string;
    createdAt?: NativeDate | null;
    amount?: number | null;
    scheduledAt?: NativeDate | null;
    walletTransactionId?: import("mongoose").Types.ObjectId | null;
    resolvedAt?: NativeDate | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>;
//# sourceMappingURL=booking-resolution.model.d.ts.map