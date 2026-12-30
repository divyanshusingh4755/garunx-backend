import { Schema, model } from "mongoose";
const homepageCitiesSchema = new Schema({
    _id: { type: String, default: "homepage-cities" },
    items: [
        {
            _id: false,
            cityId: { type: Schema.Types.ObjectId, ref: "City", required: true },
            tags: [{ type: String, trim: true, maxlength: 80 }],
            actionLabel: { type: String, trim: true, maxlength: 60, default: "" },
            actionHref: { type: String, trim: true, maxlength: 300, default: "" },
        },
    ],
    updatedBy: { type: String, required: true },
}, { timestamps: true });
export const HomepageCities = model("HomepageCities", homepageCitiesSchema);
//# sourceMappingURL=homepage-cities.model.js.map