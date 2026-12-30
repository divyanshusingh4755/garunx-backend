import { Schema, model } from "mongoose";
const schema = new Schema({
    _id: { type: String, default: "homepage-social" },
    faqIds: [{ type: Schema.Types.ObjectId, ref: "FAQ" }],
    reviewIds: [{ type: Schema.Types.ObjectId, ref: "Review" }],
    updatedBy: { type: String, required: true },
}, { timestamps: true });
export const HomepageSocial = model("HomepageSocial", schema);
//# sourceMappingURL=homepage-social.model.js.map