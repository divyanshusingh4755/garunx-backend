import nodemailer from "nodemailer";
import { renderEmail } from "./emailLayout.js";
import { emailAuditContext } from "./emailAuditContext.js";
import { safeFailureCode } from "./emailAuditPolicy.js";
export class EmailDeliveryError extends Error {
    statusCode = 503;
    emailFailureCode;
    constructor(emailFailureCode = "SMTP_UNKNOWN") {
        super("Email delivery is temporarily unavailable. Please try again.");
        this.name = "EmailDeliveryError";
        this.emailFailureCode = emailFailureCode;
    }
}
let transporter;
function getTransporter() {
    if (transporter)
        return transporter;
    const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;
    const port = Number(process.env.SMTP_PORT ?? 587);
    const secure = SMTP_SECURE === undefined ? port === 465 : SMTP_SECURE === "true";
    if (!SMTP_HOST ||
        !SMTP_USER ||
        !SMTP_PASS ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        (SMTP_SECURE !== undefined && !["true", "false"].includes(SMTP_SECURE))) {
        throw new EmailDeliveryError("SMTP_CONFIG");
    }
    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port,
        secure,
        requireTLS: !secure,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
        logger: false,
        debug: false,
        disableFileAccess: true,
        disableUrlAccess: true,
    });
    return transporter;
}
function reportFailure(operation, error) {
    // Never log SMTP errors verbatim: provider responses can contain recipients or message data.
    const code = safeFailureCode(error);
    console.error("[EMAIL] " + operation + " failed", code);
    return new EmailDeliveryError(code);
}
export class EmailService {
    static async verify() {
        try {
            await getTransporter().verify();
        }
        catch (error) {
            throw reportFailure("SMTP verification", error);
        }
    }
    static async sendEmail({ to, subject, html, text, auditKind = "DIRECT" }) {
        const context = emailAuditContext.getStore();
        const audit = context
            ? null
            : await import("../services/email-delivery-audit.service.js").catch(() => null);
        const log = audit ? await audit.beginDirectEmail(auditKind) : null;
        try {
            // Single mailbox only: no lists, address objects, display names, or header controls.
            if (typeof to !== "string" ||
                to.length > 254 ||
                !/^[^\s@<>,;:"\\]+@[^\s@<>,;:"\\]+\.[^\s@<>,;:"\\]+$/.test(to)) {
                throw new Error("A valid email recipient is required");
            }
            if (typeof subject !== "string" || !subject.trim() || /[\r\n]/.test(subject) || !html)
                throw new Error("Valid email subject and body are required");
            const result = await (async () => {
                try {
                    const info = await getTransporter().sendMail({
                        from: process.env.SMTP_FROM || process.env.SMTP_USER,
                        to,
                        subject,
                        html,
                        ...(text !== undefined && { text }),
                    });
                    if (!info.accepted?.length || info.rejected?.length)
                        throw new EmailDeliveryError("SMTP_REJECTED");
                    return info;
                }
                catch (error) {
                    throw reportFailure("SMTP delivery", error);
                }
            })();
            if (context) {
                context.acceptedAt = new Date();
                try {
                    await context.onAccepted(context.acceptedAt);
                }
                catch {
                    console.error("[EMAIL AUDIT] Could not checkpoint SMTP acceptance");
                }
            }
            else
                await audit?.finishDirectEmail(log, true);
            return { messageId: result.messageId, accepted: result.accepted, rejected: result.rejected };
        }
        catch (error) {
            const code = error instanceof EmailDeliveryError ? error.emailFailureCode : "INVALID_INPUT";
            if (context)
                context.failureCode = code;
            else
                await audit?.finishDirectEmail(log, false, code);
            throw error;
        }
    }
    // Internal API for recipients who do not have a GarunX user record.
    static sendExternalEmail(to, subject, content, auditKind = "DIRECT") {
        return this.sendEmail({ to, subject, ...renderEmail(content), auditKind });
    }
    static sendOtp(to, otp, purpose, role) {
        if (!/^\d{6}$/.test(otp))
            throw new Error("Invalid verification code");
        const title = purpose === "register" ? "Verify your email address" : "Reset your password";
        return this.sendExternalEmail(to, "GarunX – " + title, {
            title,
            code: otp,
            paragraphs: [
                "Use this code to " +
                    (purpose === "register" ? "verify" : "reset the password for") +
                    " your " +
                    role +
                    " account.",
                "This code expires in 15 minutes and can only be used once. Do not share it with anyone.",
                "If you did not request this, you can ignore this email.",
            ],
        }, purpose === "register" ? "OTP_REGISTER" : "OTP_RESET");
    }
}
//# sourceMappingURL=sendEmail.js.map