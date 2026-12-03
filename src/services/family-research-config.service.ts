import { Types } from "mongoose";
import { FamilyResearchConfig } from "../models/family-research-config.model.js";
import { HttpError } from "../utils/httpError.js";

interface UpdateFamilyResearchConfigParams {
    pricePerMember: number;
    isActive: boolean;
    updatedBy: string;
}

export class FamilyResearchConfigService {

    // Get pricing for customers and coordinators.
    static async getPricing() {
        const config = await FamilyResearchConfig.findOne({ key: "DEFAULT" })
            .select("pricePerMember currency isActive")
            .lean();

        if (!config) {
            return {
                pricePerMember: null,
                currency: "INR",
                isActive: false,
            };
        }

        return {
            pricePerMember: config.pricePerMember,
            currency: config.currency,
            isActive: config.isActive,
        };
    }

    // Get complete configuration for admin.
    static async getAdminConfig() {
        const config = await FamilyResearchConfig.findOne({ key: "DEFAULT" }).lean();

        if (!config) {
            return {
                key: "DEFAULT",
                pricePerMember: null,
                currency: "INR",
                isActive: false,
                updatedBy: null,
                createdAt: null,
                updatedAt: null,
            };
        }

        return config;
    }

    // Create or update the singleton configuration.
    static async updateConfig(params: UpdateFamilyResearchConfigParams) {
        if (!Number.isFinite(params.pricePerMember) || params.pricePerMember < 1 || Math.abs(params.pricePerMember * 100 - Math.round(params.pricePerMember * 100)) >= 0.000001) {
            throw new HttpError(400, "Invalid research price per member");
        }

        if (typeof params.isActive !== "boolean") {
            throw new HttpError(400, "isActive must be a boolean");
        }

        if (!Types.ObjectId.isValid(params.updatedBy)) {
            throw new HttpError(400, "Invalid admin ID");
        }

        const config = await FamilyResearchConfig.findOneAndUpdate(
            { key: "DEFAULT" },
            {
                $set: {
                    pricePerMember: params.pricePerMember,
                    isActive: params.isActive,
                    updatedBy: new Types.ObjectId(params.updatedBy),
                },

                $setOnInsert: {
                    key: "DEFAULT",
                    currency: "INR",
                },
            },
            {
                new: true,
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true,
            },
        ).lean();

        return config;
    }

    // Get active pricing for research request creation. This method will be used in the next development phase.
    static async getActivePricing() {
        const config = await FamilyResearchConfig.findOne({ key: "DEFAULT", isActive: true })
            .select("pricePerMember currency")
            .lean();

        if (!config) {
            throw new HttpError(503, "Family member research service is currently unavailable");
        }

        return {
            amount: config.pricePerMember,
            currency: config.currency,
        };
    }
}