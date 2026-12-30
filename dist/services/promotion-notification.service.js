import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { ReferralReward } from "../models/referralreward.model.js";
import { Role } from "../types/rbac.js";
import { NotificationService } from "./notification.service.js";
import { eligibleCouponRecipient, hasPromotionalConsent, loadEmailCoupon, } from "./promotion-email-access.service.js";
import { couponVariables } from "../utils/promotionEmail.js";
export class PromotionNotificationService {
    static async notify(coupon, recipientId, code, dedupeKey, campaign = false) {
        if (!(await eligibleCouponRecipient(code, coupon, recipientId)))
            return;
        const user = await User.findOne({
            _id: recipientId,
            role: Role.USER,
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id email")
            .lean();
        if (!user)
            return;
        const email = Boolean(user.email) && (await hasPromotionalConsent(recipientId));
        if (campaign && !email)
            return;
        return NotificationService.createFromTemplate({
            recipientId,
            recipientRole: Role.USER,
            templateCode: code,
            referenceId: coupon._id.toString(),
            variables: couponVariables(coupon),
            dedupeKey,
            channels: { email, push: !campaign, inApp: !campaign },
        });
    }
    static async handle(params) {
        const { eventId, eventType, aggregateId: id, payload } = params;
        if (!Types.ObjectId.isValid(id))
            throw new Error("Invalid promotion event reference");
        if (eventType === "REFERRAL.REWARD_AWARDED") {
            if (payload.rewardId !== id || eventId !== eventType + ":" + id)
                throw new Error("Invalid reward event");
            const reward = await ReferralReward.findById(id)
                .select("status referrerUserId referredUserId referrerCouponId referredCouponId referrerRewardAmount referredRewardAmount")
                .lean();
            if (!reward ||
                reward.status !== "AWARDED" ||
                !reward.referrerCouponId ||
                !reward.referredCouponId ||
                reward.referrerUserId.toString() === reward.referredUserId.toString() ||
                reward.referrerCouponId.toString() === reward.referredCouponId.toString())
                return { skipped: true };
            for (const [couponId, userId, amount] of [
                [reward.referrerCouponId, reward.referrerUserId, reward.referrerRewardAmount],
                [reward.referredCouponId, reward.referredUserId, reward.referredRewardAmount],
            ]) {
                const coupon = await loadEmailCoupon(couponId.toString());
                if (!coupon || coupon.discountType !== "FIXED" || coupon.discount !== amount)
                    continue;
                await this.notify(coupon, userId.toString(), "REFERRAL_COUPON_ASSIGNED", "referral-coupon:" + couponId.toString());
            }
            return { processed: true };
        }
        if (payload.couponId !== id ||
            typeof payload.recipientId !== "string" ||
            !Types.ObjectId.isValid(payload.recipientId))
            throw new Error("Invalid coupon event");
        const recipientId = payload.recipientId;
        if (eventType === "COUPON.ASSIGNED") {
            const prefix = eventType + ":" + id + ":" + recipientId + ":";
            const code = payload.templateCode;
            if (!eventId.startsWith(prefix) ||
                !/^\d+$/.test(eventId.slice(prefix.length)) ||
                (code !== "REFERRAL_COUPON_ASSIGNED" && code !== "COUPON_ASSIGNED"))
                throw new Error("Invalid assignment event");
            const coupon = await loadEmailCoupon(id);
            if (!coupon)
                return { skipped: true };
            const key = code === "REFERRAL_COUPON_ASSIGNED"
                ? "COUPON:REFERRAL_ASSIGNED:" +
                    id +
                    ":" +
                    recipientId +
                    ":" +
                    eventId.slice(prefix.length)
                : eventId;
            await this.notify(coupon, recipientId, code, key);
            return { processed: true };
        }
        if (eventType === "COUPON.PROMOTION_REQUESTED") {
            if (eventId !== eventType + ":" + id + ":" + recipientId)
                throw new Error("Invalid campaign event");
            const coupon = await loadEmailCoupon(id);
            if (coupon)
                await this.notify(coupon, recipientId, "PUBLIC_COUPON_PROMOTION", eventId, true);
            return { processed: true };
        }
        throw new Error("Unsupported promotion event");
    }
}
//# sourceMappingURL=promotion-notification.service.js.map