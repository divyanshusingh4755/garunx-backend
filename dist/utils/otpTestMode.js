import { Role } from "../types/rbac.js";
/** Expose codes only in an explicitly enabled, isolated non-production environment. */
export function isOtpTestMode() {
    return ((process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
        process.env.OTP_TEST_MODE === "true");
}
/** Password recovery exposes credentials only for explicitly allowlisted test identities. */
export function canExposeResetOtp(email, role) {
    if (!isOtpTestMode() || (role !== Role.USER && role !== Role.COORDINATOR))
        return false;
    const allowed = (process.env.OTP_TEST_RESET_EMAILS ?? "")
        .split(",")
        .map(value => value.trim().toLowerCase())
        .filter(Boolean);
    return allowed.includes(email.trim().toLowerCase());
}
//# sourceMappingURL=otpTestMode.js.map