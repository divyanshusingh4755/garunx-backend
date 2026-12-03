import { Schema, model } from "mongoose";
const familyResearchConfigSchema = new Schema({
    key: {
        type: String,
        enum: ["DEFAULT"],
        default: "DEFAULT",
        required: true,
        unique: true,
        immutable: true,
    },
    pricePerMember: {
        type: Number,
        required: true,
        min: 1,
        validate: {
            validator: (value) => Number.isFinite(value) &&
                Math.abs(value * 100 -
                    Math.round(value * 100)) < 0.000001,
            message: "Price must have at most two decimal places",
        },
    },
    currency: {
        type: String,
        enum: ["INR"],
        default: "INR",
        required: true,
        immutable: true,
    },
    isActive: {
        type: Boolean,
        default: true,
    },
    updatedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
}, {
    timestamps: true,
    versionKey: false,
});
export const FamilyResearchConfig = model("FamilyResearchConfig", familyResearchConfigSchema);
//# sourceMappingURL=family-research-config.model.js.map