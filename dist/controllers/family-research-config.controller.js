import { FamilyResearchConfigService } from "../services/family-research-config.service.js";
import { HttpError } from "../utils/httpError.js";
// USER / COORDINATOR Get current family research pricing.
export const getFamilyResearchPricing = async (_req, res, next) => {
    try {
        const pricing = await FamilyResearchConfigService.getPricing();
        res.status(200).json({
            success: true,
            message: "Family research pricing fetched successfully",
            data: pricing,
        });
    }
    catch (error) {
        next(error);
    }
};
// ADMIN Get complete research configuration.
export const getFamilyResearchAdminConfig = async (_req, res, next) => {
    try {
        const config = await FamilyResearchConfigService.getAdminConfig();
        res.status(200).json({
            success: true,
            message: "Family research configuration fetched successfully",
            data: config,
        });
    }
    catch (error) {
        next(error);
    }
};
// ADMIN Create or update research configuration.
export const updateFamilyResearchConfig = async (req, res, next) => {
    try {
        const adminId = req.user?.userId;
        if (!adminId) {
            throw new HttpError(401, "Authentication required");
        }
        const { pricePerMember, isActive } = req.body;
        const config = await FamilyResearchConfigService.updateConfig({
            pricePerMember,
            isActive,
            updatedBy: adminId,
        });
        res.status(200).json({
            success: true,
            message: "Family research configuration updated successfully",
            data: config,
        });
    }
    catch (error) {
        next(error);
    }
};
//# sourceMappingURL=family-research-config.controller.js.map