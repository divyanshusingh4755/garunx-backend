import { Schema } from "mongoose";
export declare const AuditLog: import("mongoose").Model<{
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
}, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
}, {
    id: string;
}, {
    versionKey: false;
    strict: "throw";
    collection: string;
}> & Omit<{
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
} & {
    _id: import("mongoose").Types.ObjectId;
}, "id"> & {
    id: string;
}, Schema<any, import("mongoose").Model<any, any, any, any, any, any, any>, {}, {}, {}, {}, {
    versionKey: false;
    strict: "throw";
    collection: string;
}, {
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
}, import("mongoose").Document<unknown, {}, {
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
}, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "versionKey" | "collection" | "strict"> & {
    versionKey: false;
    strict: "throw";
    collection: string;
}> & Omit<{
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
} & {
    _id: import("mongoose").Types.ObjectId;
}, "id"> & {
    id: string;
}, unknown, {
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>, {
    action: string;
    actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    requestId?: string | null;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
} & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
}>;
//# sourceMappingURL=audit-log.model.d.ts.map