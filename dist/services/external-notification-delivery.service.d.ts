import type { ClientSession } from "mongoose";
import type { NotificationEmailJobData } from "../queues/notification-email.queue.js";
type ExternalData = Exclude<NotificationEmailJobData, {
    notificationId: string;
}>;
export declare function persistExternalEmail(jobId: string, referenceId: string, data: ExternalData, session?: ClientSession): Promise<void>;
export declare function deliverExternalEmail(data: ExternalData, jobId?: string): Promise<{
    messageId: string;
    accepted: (string | import("nodemailer/lib/mailer/index.js").Address)[];
    rejected: (string | import("nodemailer/lib/mailer/index.js").Address)[];
} | {
    skipped: boolean;
    messageId?: never;
} | {
    messageId: string;
    skipped?: never;
}>;
export declare function deliverDurableExternalEmail(jobId: string, value: unknown, attempt: number): Promise<{
    skipped: true;
    reason: string;
} | {
    messageId: string;
    accepted: (string | import("nodemailer/lib/mailer/index.js").Address)[];
    rejected: (string | import("nodemailer/lib/mailer/index.js").Address)[];
} | {
    skipped: boolean;
    messageId?: never;
} | {
    messageId: string;
    skipped?: never;
}>;
export {};
//# sourceMappingURL=external-notification-delivery.service.d.ts.map