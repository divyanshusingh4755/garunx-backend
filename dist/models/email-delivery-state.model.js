import { Schema, model } from "mongoose";
const schema = new Schema(
  {
    _id: { type: String, required: true },
    leaseToken: String,
    leaseUntil: { type: Date, required: true },
    acceptedAt: Date,
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const EmailDeliveryState = model("EmailDeliveryState", schema);
//# sourceMappingURL=email-delivery-state.model.js.map
