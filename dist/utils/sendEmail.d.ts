import { type BrandedEmail } from "./emailLayout.js";
import { type EmailFailureCode } from "./emailAuditPolicy.js";
type DirectKind = "DIRECT" | "OTP_REGISTER" | "OTP_RESET";
export interface SendEmailParams {
    auditKind?: DirectKind;
    to: string;
    subject: string;
    html: string;
    text?: string;
}
export declare class EmailDeliveryError extends Error {
    readonly statusCode = 503;
    readonly emailFailureCode: EmailFailureCode;
    constructor(emailFailureCode?: EmailFailureCode);
}
export declare class EmailService {
    static verify(): Promise<void>;
    static sendEmail({ to, subject, html, text, auditKind }: SendEmailParams): Promise<{
        messageId: string;
        accepted: (string | import("nodemailer/lib/mailer/index.js").Address)[];
        rejected: (string | import("nodemailer/lib/mailer/index.js").Address)[];
    }>;
    static sendExternalEmail(to: string, subject: string, content: BrandedEmail, auditKind?: DirectKind): Promise<{
        messageId: string;
        accepted: (string | import("nodemailer/lib/mailer/index.js").Address)[];
        rejected: (string | import("nodemailer/lib/mailer/index.js").Address)[];
    }>;
    static sendOtp(to: string, otp: string, purpose: "register" | "reset", role: string): Promise<{
        messageId: string;
        accepted: (string | import("nodemailer/lib/mailer/index.js").Address)[];
        rejected: (string | import("nodemailer/lib/mailer/index.js").Address)[];
    }>;
}
export {};
//# sourceMappingURL=sendEmail.d.ts.map