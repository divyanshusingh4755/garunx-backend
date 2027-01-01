import { model, Schema } from "mongoose";
const runSchema = new Schema({
    startedAt: Date,
    finishedAt: Date,
    durationMs: Number,
    status: { type: String, enum: ["SUCCESS", "PARTIAL_FAILURE", "FAILED"] },
    counts: Schema.Types.Mixed,
    errorCode: String,
}, { _id: false });
const jobSchema = new Schema({
    _id: { type: String, required: true },
    intervalMs: Number,
    lastSlot: Number,
    leaseToken: String,
    leaseExpiresAt: Date,
    lastStartedAt: Date,
    lastHeartbeatAt: Date,
    lastFinishedAt: Date,
    lastSuccessAt: Date,
    lastStatus: String,
    lastErrorCode: String,
    runCount: { type: Number, default: 0 },
    successCount: { type: Number, default: 0 },
    failureCount: { type: Number, default: 0 },
    recentRuns: { type: [runSchema], default: [] },
}, { versionKey: false });
export const BackgroundJob = model("BackgroundJob", jobSchema);
const workerSchema = new Schema({
    _id: { type: String, required: true },
    name: { type: String, required: true, index: true },
    instanceId: String,
    state: String,
    heartbeatAt: Date,
    lastCycleAt: Date,
    lastCompletedAt: Date,
    lastFailedAt: Date,
    lastErrorCode: String,
    completedCount: Number,
    failedCount: Number,
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { versionKey: false });
export const BackgroundWorker = model("BackgroundWorker", workerSchema);
//# sourceMappingURL=background-health.model.js.map