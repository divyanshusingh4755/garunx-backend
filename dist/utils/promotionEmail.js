export const PROMOTION_EMAIL_CODES = new Set([
    "REFERRAL_COUPON_ASSIGNED",
    "COUPON_ASSIGNED",
    "PUBLIC_COUPON_PROMOTION",
]);
export function promotionalEmailAllowed(preference) {
    return (preference?.promotionalEmailConsent === true &&
        preference.categories?.promotional === true &&
        preference.channels?.email === true);
}
export function couponEmailCurrent(code, coupon, recipientId, now = new Date()) {
    if (!PROMOTION_EMAIL_CODES.has(code) ||
        coupon.isActive !== true ||
        !["ALL", "SERVICE", "PACKAGE", "REFERRAL"].includes(coupon.applicableOn) ||
        !Number.isFinite(coupon.discount) ||
        coupon.discount <= 0 ||
        !["FIXED", "PERCENTAGE"].includes(coupon.discountType) ||
        (coupon.discountType === "PERCENTAGE" && coupon.discount > 100) ||
        !Number.isFinite(coupon.usageLimit) ||
        coupon.usageLimit < 0 ||
        !Number.isFinite(coupon.usedCount) ||
        coupon.usedCount < 0 ||
        (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) ||
        (coupon.validTill && coupon.validTill < now) ||
        (coupon.validFrom && coupon.validTill && coupon.validFrom > coupon.validTill))
        return false;
    if (code === "PUBLIC_COUPON_PROMOTION") {
        return (!coupon.assignedUserId &&
            coupon.applicableOn !== "REFERRAL" &&
            (!coupon.validFrom || coupon.validFrom <= now));
    }
    return (Boolean(coupon.assignedUserId && String(coupon.assignedUserId) === recipientId) &&
        (code === "REFERRAL_COUPON_ASSIGNED"
            ? coupon.applicableOn === "REFERRAL"
            : coupon.applicableOn !== "REFERRAL"));
}
const dateText = (value) => new Date(value).toISOString().replace("T", " ").replace(".000Z", " UTC").replace("Z", " UTC");
export function couponVariables(coupon) {
    return {
        couponName: coupon.name,
        couponCode: coupon.couponCode,
        discountText: coupon.discountType === "PERCENTAGE" ? `${coupon.discount}%` : `₹${coupon.discount}`,
        validityText: coupon.validTill ? dateText(coupon.validTill) : "No expiry date",
    };
}
export function couponEmailContent(code, coupon) {
    if (!PROMOTION_EMAIL_CODES.has(code))
        return null;
    const title = code === "PUBLIC_COUPON_PROMOTION"
        ? "A GarunX coupon offer"
        : "A coupon has been added to your GarunX account";
    if (!coupon)
        return { title, paragraphs: ["Sign in to GarunX to review available coupons."] };
    const v = couponVariables(coupon);
    const scope = coupon.applicableOn === "SERVICE"
        ? "Selected services only"
        : coupon.applicableOn === "PACKAGE"
            ? "Selected packages only"
            : "Eligible bookings";
    const paragraphs = [
        `${v.couponName} — code: ${v.couponCode}. Discount: ${v.discountText}.`,
        `Validity: ${coupon.validFrom ? "From " + dateText(coupon.validFrom) + "; " : ""}${coupon.validTill ? "until " + dateText(coupon.validTill) : "no expiry date"}.`,
        `Applies to: ${scope}.`,
        ...(coupon.minOrderAmount > 0 ? [`Minimum order: ₹${coupon.minOrderAmount}.`] : []),
        ...(coupon.discountType === "PERCENTAGE" && coupon.maxDiscountAmount != null
            ? [`Maximum discount: ₹${coupon.maxDiscountAmount}.`]
            : []),
        ...(coupon.isFirstOrderOnly ? ["First paid order only."] : []),
        "Subject to availability, account eligibility, usage limits and checkout validation. Coupons are discounts, not cash or wallet credits.",
        "To stop promotional email, turn off Promotional notifications in your GarunX notification preferences.",
    ];
    return { title, paragraphs };
}
//# sourceMappingURL=promotionEmail.js.map