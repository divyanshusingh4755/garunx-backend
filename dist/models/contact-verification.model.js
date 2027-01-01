import { Schema, model, Types } from "mongoose";
const schema = new Schema({
    _id: { type: Schema.Types.ObjectId, required: true },
    requestId: { type: String, required: true },
    type: { type: String, enum: ["EMAIL", "PHONE"], required: true },
    target: { type: String, required: true },
    snapshot: { type: String, required: true },
    targetDigest: { type: String, required: true },
    proofType: { type: String, enum: ["EMAIL", "PHONE", "PASSWORD"], required: true },
    proofTarget: String,
    proofDigest: String,
    status: { type: String, enum: ["DELIVERING", "PENDING", "FAILED", "CONSUMED"], required: true },
    attempts: { type: Number, default: 0 },
    issuedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    testMode: { type: Boolean, default: false },
}, { versionKey: false });
// TTL cleans the *challenge*, never the user. No public CRUD endpoints.
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const ContactVerification = model("ContactVerification", schema);
//# sourceMappingURL=contact-verification.model.js.map