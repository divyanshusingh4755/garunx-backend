import { PromotionCampaignService } from "../services/promotion-campaign.service.js";
import { HttpError } from "../utils/httpError.js";
export const queueCouponPromotion = async (req, res) => {
    try {
        const { couponId, recipientIds } = req.body;
        const data = await PromotionCampaignService.queueCouponPromotion(couponId, recipientIds);
        return res
            .status(202)
            .json({ success: true, message: "Coupon promotion request processed", data });
    }
    catch (error) {
        if (error instanceof HttpError)
            return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error("Failed to queue coupon promotion");
        return res.status(500).json({ success: false, message: "Unable to queue coupon promotion" });
    }
};
//# sourceMappingURL=promotion-campaign.controller.js.map