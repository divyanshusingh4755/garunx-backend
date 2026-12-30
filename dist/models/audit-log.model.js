import { Schema, model } from "mongoose";
const schema = new Schema({
    actorId: { type: Schema.Types.ObjectId, ref: "User", immutable: true },
    actorRole: {
        type: String,
        enum: ["ADMIN", "USER", "COORDINATOR", "SYSTEM"],
        required: true,
        immutable: true,
    },
    action: { type: String, required: true, maxlength: 100, immutable: true },
    resourceType: { type: String, required: true, maxlength: 80, immutable: true },
    resourceId: { type: String, maxlength: 128, immutable: true },
    outcome: {
        type: String,
        enum: ["SUCCESS", "DENIED", "FAILURE"],
        required: true,
        immutable: true,
    },
    requestId: { type: String, maxlength: 128, immutable: true },
    occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { versionKey: false, strict: "throw", collection: "auditlogs" });
schema.index({ occurredAt: -1, _id: -1 });
schema.index({ actorId: 1, occurredAt: -1 });
schema.index({ resourceType: 1, resourceId: 1, occurredAt: -1 });
schema.index({ action: 1, outcome: 1, occurredAt: -1 });
// No TTL: retention must be explicitly approved. Database privileges remain essential.
export const AuditLog = model("AuditLog", schema);
//# sourceMappingURL=audit-log.model.js.map