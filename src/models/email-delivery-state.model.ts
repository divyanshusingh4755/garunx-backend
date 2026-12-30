import { Schema, model } from "mongoose";

// Only logical queue key (hashed), lease and acceptance time. Never store mail body or recipient.
interface EmailDeliveryStateData {
  _id: string;
  leaseToken?: string;
  leaseUntil: Date;
  acceptedAt?: Date;
  expiresAt: Date;
}
const schema = new Schema<EmailDeliveryStateData>(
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
export const EmailDeliveryState = model<EmailDeliveryStateData>("EmailDeliveryState", schema);
