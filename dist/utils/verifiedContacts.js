import { Role } from "../types/rbac.js";
import { normalizeIndianPhone } from "./sendSms.js";
export function verifiedEmail(user) {
    return user.isEmailVerified === true ? user.email?.trim().toLowerCase() || undefined : undefined;
}
export function verifiedPhone(user) {
    if (!user.phoneNumber || !user.verifiedPhoneNumber)
        return undefined;
    try {
        const phone = normalizeIndianPhone(user.phoneNumber);
        return normalizeIndianPhone(user.verifiedPhoneNumber) === phone ? phone : undefined;
    }
    catch {
        return undefined;
    }
}
export function contactVerificationStatus(user) {
    const isEmailVerified = Boolean(verifiedEmail(user));
    const isPhoneVerified = Boolean(verifiedPhone(user));
    return {
        isEmailVerified,
        isPhoneVerified,
        isContactFullyVerified: isEmailVerified && isPhoneVerified,
    };
}
// Keep password-based access for legacy primary-only accounts so they can reverify.
// Never interpret this compatibility as ownership for recovery, invitations, or email delivery.
// Directly provisioned ADMIN accounts retain their existing password login.
export function canUseLoginIdentifier(user, identifier) {
    const normalized = identifier.trim().toLowerCase();
    if (user.email?.trim().toLowerCase() === normalized) {
        return (user.isEmailVerified === true ||
            (user.isEmailVerified === undefined &&
                (user.role === Role.ADMIN || user.isOtpVerified === true)));
    }
    try {
        const phone = normalizeIndianPhone(normalized);
        if (!user.phoneNumber || normalizeIndianPhone(user.phoneNumber) !== phone)
            return false;
        return (verifiedPhone(user) === phone ||
            user.role === Role.ADMIN ||
            (!user.email && !user.verifiedPhoneNumber && user.isOtpVerified === true));
    }
    catch {
        return false;
    }
}
// Admin provisioning has a deliberate legacy exception. No equivalent exception for customers.
export const passwordRecoveryEmailFilter = () => ({
    $or: [{ isEmailVerified: true }, { role: Role.ADMIN, isEmailVerified: { $exists: false } }],
});
//# sourceMappingURL=verifiedContacts.js.map