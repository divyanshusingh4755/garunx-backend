import { Schema, model } from "mongoose";
const schema = new Schema(
  {
    key: { type: String, unique: true, required: true },
    items: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
export const MenuConfig = model("MenuConfig", schema);
//# sourceMappingURL=menu-config.model.js.map
