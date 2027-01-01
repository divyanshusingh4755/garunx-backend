import { Schema, model } from "mongoose";
const schema = new Schema({
    _id: { type: String, required: true },
    bookingId: { type: Schema.Types.ObjectId, required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, required: true },
    reason: { type: String, required: true },
    fingerprint: { type: String, required: true },
    amount: Number,
    scheduledAt: Date,
    status: { type: String, enum: ["RESOLVED", "PENDING_FUNDS"], required: true },
    walletTransactionId: Schema.Types.ObjectId,
    createdAt: Date,
    resolvedAt: Date,
}, { versionKey: false });
schema.index({ bookingId: 1, createdAt: -1 });
export const BookingResolution = model("BookingResolution", schema);
//# sourceMappingURL=booking-resolution.model.js.map