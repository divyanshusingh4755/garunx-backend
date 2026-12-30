export const EMAIL_LOG_STATUSES = [
    "PROCESSING",
    "SMTP_ACCEPTED",
    "FAILED",
    "SKIPPED",
    "UNKNOWN",
];
export const EMAIL_LOG_KINDS = [
    "NOTIFICATION",
    "ADMIN_APPLICATION",
    "BOOKING_BENEFICIARY",
    "FAMILY_TREE_INVITATION",
    "OTP_REGISTER",
    "OTP_RESET",
    "DIRECT",
];
export const EMAIL_FAILURE_CODES = [
    "SMTP_CONFIG",
    "SMTP_AUTH",
    "SMTP_NETWORK",
    "SMTP_TEMPORARY",
    "SMTP_REJECTED",
    "SMTP_UNKNOWN",
    "INVALID_INPUT",
    "PROCESSING_FAILED",
    "DELIVERY_BUSY",
    "STALE_OR_INELIGIBLE",
    "ALREADY_ACCEPTED",
    "ACCEPTANCE_UNCERTAIN",
];
export function safeFailureCode(error) {
    const e = error;
    if (e && EMAIL_FAILURE_CODES.includes(e.emailFailureCode))
        return e.emailFailureCode;
    if (e?.code === "EAUTH" || e?.responseCode === 535)
        return "SMTP_AUTH";
    if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ECONNRESET", "ECONNREFUSED"].includes(String(e?.code)))
        return "SMTP_NETWORK";
    if (typeof e?.responseCode === "number" && e.responseCode >= 400 && e.responseCode < 500)
        return "SMTP_TEMPORARY";
    if (e?.code === "EENVELOPE" ||
        (typeof e?.responseCode === "number" && e.responseCode >= 500 && e.responseCode < 600))
        return "SMTP_REJECTED";
    return "SMTP_UNKNOWN";
}
export function retentionDays(value = process.env.EMAIL_LOG_RETENTION_DAYS) {
    const n = Number(value ?? 30);
    return Number.isInteger(n) && n >= 7 && n <= 180 ? n : 30;
}
export const expiryDate = (days) => new Date(Date.now() + days * 86400000);
export const safeId = (value) => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value) ? value.toLowerCase() : undefined;
export const safeTemplateCode = (value) => typeof value === "string" && /^[A-Z0-9_]{1,100}$/.test(value) ? value : undefined;
export function safeQueueJobId(value) {
    if (typeof value !== "string")
        return undefined;
    return /^(?:email-[a-f0-9]{24}|email-retry-[a-f0-9]{24}-\d+|beneficiary-[a-f0-9]{64}|family-invite-[a-f0-9]{24}|admin-application-[a-f0-9]{24}-(?:submitted|approved|rejected))$/.test(value)
        ? value
        : undefined;
}
//# sourceMappingURL=emailAuditPolicy.js.map