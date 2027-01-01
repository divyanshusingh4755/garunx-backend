import { model, Schema } from "mongoose";
// A provider captured money that cannot safely be applied to the current booking.
// Unique order/payment key prevents duplicate incidents across webhook and cron.
const schema = new Schema({
    _id: { type: String, required: true },
    bookingId: { type: Schema.Types.ObjectId, index: true },
    researchRequestId: { type: Schema.Types.ObjectId, index: true },
    providerOrderId: { type: String, required: true },
    providerPaymentId: { type: String, required: true },
    amount: Number,
    currency: String,
    reason: {
        type: String,
        enum: [
            "LATE_PAYMENT",
            "SUPERSEDED_ORDER",
            "AMOUNT_MISMATCH",
            "CART_STATE_CONFLICT",
            "DUPLICATE_CAPTURE",
        ],
        required: true,
    },
    status: { type: String, default: "OPEN", enum: ["OPEN", "RESOLVED"], index: true },
    resolution: {
        action: String,
        reason: String,
        actorId: Schema.Types.ObjectId,
        resolvedAt: Date,
        providerRefundIds: [String],
    },
    firstSeenAt: Date,
    lastSeenAt: Date,
}, { versionKey: false });
schema.index({ status: 1, firstSeenAt: -1 });
export const BookingPaymentIncident = model("BookingPaymentIncident", schema);
//# sourceMappingURL=booking-payment-incident.model.js.map