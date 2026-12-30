import { Schema, model } from "mongoose";
const featuredSchema = new Schema({
    _id: { type: String, default: "homepage-featured" },
    serviceIds: [{ type: Schema.Types.ObjectId, ref: "Service" }],
    packageIds: [{ type: Schema.Types.ObjectId, ref: "Package" }],
    updatedBy: { type: String, required: true },
}, { timestamps: true });
export const HomepageFeatured = model("HomepageFeatured", featuredSchema);
//# sourceMappingURL=homepage-featured.model.js.map