import { Schema, model, Types } from "mongoose";
import {
  EMAIL_LOG_KINDS,
  EMAIL_LOG_STATUSES,
  EMAIL_FAILURE_CODES,
} from "../utils/emailAuditPolicy.js";
const schema = new Schema(
  {
    kind: { type: String, enum: EMAIL_LOG_KINDS, required: true },
    status: { type: String, enum: EMAIL_LOG_STATUSES, required: true },
    source: { type: String, enum: ["DIRECT", "QUEUE"], required: true },
    notificationId: { type: Schema.Types.ObjectId },
    referenceId: { type: Schema.Types.ObjectId },
    templateCode: { type: String, maxlength: 100 },
    queueJobId: { type: String, maxlength: 120, select: false },
    attempt: Number,
    maxAttempts: Number,
    finalAttempt: Boolean,
    errorCode: { type: String, enum: EMAIL_FAILURE_CODES },
    startedAt: { type: Date, required: true },
    finishedAt: Date,
    acceptedAt: Date,
    durationMs: Number,
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ startedAt: -1, _id: -1 });
schema.index({ status: 1, startedAt: -1 });
schema.index({ kind: 1, startedAt: -1 });
schema.index({ notificationId: 1, startedAt: -1 });
schema.index({ templateCode: 1, startedAt: -1 });
export const EmailDeliveryLog = model("EmailDeliveryLog", schema);
//# sourceMappingURL=email-delivery-log.model.js.map
