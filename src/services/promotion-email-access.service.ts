import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { Coupon } from "../models/coupon.model.js";
import { Booking } from "../models/booking.model.js";
import { NotificationPreference } from "../models/notification-preference.model.js";
import { NotificationTemplate } from "../models/notification-template.model.js";
import { Role } from "../types/rbac.js";
import {
  couponEmailContent,
  couponEmailCurrent,
  promotionalEmailAllowed,
} from "../utils/promotionEmail.js";

export const loadEmailCoupon = (id: string) =>
  Coupon.findById(id)
    .select(
      "name couponCode applicableOn assignedUserId discount discountType usageLimit usedCount validFrom validTill minOrderAmount maxDiscountAmount isFirstOrderOnly isActive",
    )
    .lean();

export async function hasPromotionalConsent(userId: string) {
  const preference = await NotificationPreference.findOne({ userId })
    .select("promotionalEmailConsent categories.promotional channels.email")
    .lean();
  return promotionalEmailAllowed(preference);
}
export async function eligibleCouponRecipient(
  code: string,
  coupon: NonNullable<Awaited<ReturnType<typeof loadEmailCoupon>>>,
  recipientId: string,
) {
  if (!couponEmailCurrent(code, coupon, recipientId)) return false;
  if (
    coupon.isFirstOrderOnly &&
    (await Booking.exists({
      userId: recipientId,
      isDeleted: { $ne: true },
      "payment.status": "PAID",
    }))
  )
    return false;
  return true;
}
export async function authorizedPromotionEmail(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  role: Role,
  email: string,
) {
  if (
    role !== Role.USER ||
    !referenceId ||
    !Types.ObjectId.isValid(referenceId) ||
    !(await hasPromotionalConsent(recipientId))
  )
    return null;
  if (
    !(await User.exists({
      _id: recipientId,
      role: Role.USER,
      email,
      isActive: true,
      isOtpVerified: true,
      isEmailVerified: true,
    }))
  )
    return null;
  // A disabled or recategorized template cannot bypass marketing consent.
  if (
    !(await NotificationTemplate.exists({
      code,
      isActive: true,
      category: "PROMOTIONAL",
      preferenceMode: "OPTIONAL",
    }))
  )
    return null;
  const coupon = await loadEmailCoupon(referenceId);
  return coupon && (await eligibleCouponRecipient(code, coupon, recipientId))
    ? couponEmailContent(code, coupon)
    : null;
}
