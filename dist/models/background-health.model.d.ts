import { Schema } from "mongoose";
export declare const BackgroundJob: import("mongoose").Model<{
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
}, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
}, {
    id: string;
}, {
    versionKey: false;
}> & Omit<{
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, Schema<any, import("mongoose").Model<any, any, any, any, any, any, any>, {}, {}, {}, {}, {
    versionKey: false;
}, {
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
}, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "versionKey"> & {
    versionKey: false;
}> & Omit<{
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, unknown, {
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>, {
    _id: string;
    successCount: number;
    failureCount: number;
    runCount: number;
    recentRuns: import("mongoose").Types.DocumentArray<{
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
    leaseToken?: string | null;
    intervalMs?: number | null;
    lastSlot?: number | null;
    leaseExpiresAt?: NativeDate | null;
    lastStartedAt?: NativeDate | null;
    lastHeartbeatAt?: NativeDate | null;
    lastFinishedAt?: NativeDate | null;
    lastSuccessAt?: NativeDate | null;
    lastStatus?: string | null;
    lastErrorCode?: string | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>;
export declare const BackgroundWorker: import("mongoose").Model<{
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
}, {}, {}, {
    id: string;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
}, {
    id: string;
}, {
    versionKey: false;
}> & Omit<{
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, Schema<any, import("mongoose").Model<any, any, any, any, any, any, any>, {}, {}, {}, {}, {
    versionKey: false;
}, {
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
}, import("mongoose").Document<unknown, {}, {
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
}, {
    id: string;
}, Omit<import("mongoose").DefaultSchemaOptions, "versionKey"> & {
    versionKey: false;
}> & Omit<{
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
} & Required<{
    _id: string;
}>, "id"> & {
    id: string;
}, unknown, {
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>, {
    _id: string;
    name: string;
    expiresAt: NativeDate;
    state?: string | null;
    lastErrorCode?: string | null;
    instanceId?: string | null;
    heartbeatAt?: NativeDate | null;
    lastCycleAt?: NativeDate | null;
    lastCompletedAt?: NativeDate | null;
    lastFailedAt?: NativeDate | null;
    completedCount?: number | null;
    failedCount?: number | null;
} & Required<{
    _id: string;
}> & {
    __v: number;
}>;
//# sourceMappingURL=background-health.model.d.ts.map