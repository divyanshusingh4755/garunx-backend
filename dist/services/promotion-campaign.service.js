import { Types } from "mongoose";
import { OutboxEvent } from "../models/outbox-event.model.js";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { eligibleCouponRecipient, hasPromotionalConsent, loadEmailCoupon, } from "./promotion-email-access.service.js";
import { couponEmailCurrent } from "../utils/promotionEmail.js";
import { HttpError } from "../utils/httpError.js";
// Explicit customer IDs only. One campaign event per public coupon and user, even on HTTP retries.
// Never use this endpoint to infer consent or send arbitrary email addresses.
export class PromotionCampaignService {
    static async queueCouponPromotion(couponId, recipientIds) {
        if (!Types.ObjectId.isValid(couponId) ||
            !Array.isArray(recipientIds) ||
            recipientIds.length < 1 ||
            recipientIds.length > 100 ||
            recipientIds.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id)))
            throw new HttpError(400, "Select 1 to 100 valid user IDs and a valid coupon");
        couponId = couponId.toLowerCase();
        const coupon = await loadEmailCoupon(couponId);
        if (!coupon || !couponEmailCurrent("PUBLIC_COUPON_PROMOTION", coupon, ""))
            throw new HttpError(409, "Coupon is not an available public offer");
        const ids = [...new Set(recipientIds.map((id) => id.toLowerCase()))];
        let queued = 0, alreadyQueued = 0, skipped = 0;
        for (const id of ids) {
            const user = await User.findOne({
                _id: id,
                role: Role.USER,
                isActive: true,
                isOtpVerified: true,
            })
                .select("_id email")
                .lean();
            if (!user?.email ||
                !(await hasPromotionalConsent(id)) ||
                !(await eligibleCouponRecipient("PUBLIC_COUPON_PROMOTION", coupon, id))) {
                skipped++;
                continue;
            }
            const eventType = DOMAIN_EVENTS.COUPON_PROMOTION_REQUESTED;
            const eventId = eventType + ":" + couponId + ":" + id;
            try {
                const result = await OutboxEvent.updateOne({ eventId }, {
                    $setOnInsert: {
                        eventId,
                        eventType,
                        aggregateType: "COUPON",
                        aggregateId: couponId,
                        payload: { couponId, recipientId: id },
                        status: "PENDING",
                        attempts: 0,
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    },
                }, { upsert: true, runValidators: true, timestamps: false, setDefaultsOnInsert: true });
                if (result.upsertedCount === 1)
                    queued++;
                else
                    alreadyQueued++;
            }
            catch (error) {
                if (error?.code === 11000)
                    alreadyQueued++;
                else
                    throw error;
            }
        }
        return { requested: ids.length, queued, alreadyQueued, skipped };
    }
}
//# sourceMappingURL=promotion-campaign.service.js.map