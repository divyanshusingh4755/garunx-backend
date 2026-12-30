import { Schema, model } from "mongoose";
const schema = new Schema(
  {
    capability: { type: String, required: true, unique: true },
    requiredPermissions: {
      type: [String],
      required: true,
      validate: (v) => v.length > 0,
    },
    matchType: { type: String, enum: ["ANY", "ALL"], required: true },
    isActive: { type: Boolean, required: true, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
export const AuthorizationPolicy = model("AuthorizationPolicy", schema);
//# sourceMappingURL=authorization-policy.model.js.map
