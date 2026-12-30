import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
export const OTP_TTL_MS = 15 * 60 * 1000;
export const OTP_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const GRANT_TTL_MS = 10 * 60 * 1000;
export function generateOtp() {
    return randomInt(0, 1_000_000).toString().padStart(6, "0");
}
export function otpDigest(purpose, email, role, otp) {
    const secret = process.env.EMAIL_OTP_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32)
        throw Object.assign(new Error("Email verification is not configured"), { statusCode: 503 });
    if (!/^\d{6}$/.test(otp))
        throw new Error("Invalid OTP");
    return (purpose +
        ":v1:" +
        createHmac("sha256", secret)
            .update(JSON.stringify([purpose, email.toLowerCase(), role, otp]))
            .digest("hex"));
}
export function generateGrant() {
    return randomBytes(32).toString("hex");
}
export function grantDigest(purpose, token) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
        throw new Error("Invalid or expired verification credential");
    return purpose + ":grant:v1:" + createHash("sha256").update(token).digest("hex");
}
//# sourceMappingURL=emailOtp.js.map