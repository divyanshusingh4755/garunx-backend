import type { BeneficiaryEvent, BookingReminderHours } from "../utils/bookingEmail.js";
import { Queue } from "bullmq";
export type NotificationEmailJobData = {
    kind?: "notification";
    notificationId: string;
} | {
    kind: "admin-application";
    applicationId: string;
    event: "submitted" | "approved" | "rejected";
} | {
    kind: "booking-beneficiary";
    bookingId: string;
    event: BeneficiaryEvent;
    recipientHash: string;
    expectedTime?: number;
    reminderHours?: BookingReminderHours;
} | {
    kind: "family-tree-invitation";
    requestId: string;
    recipientHash: string;
};
export declare const notificationEmailQueue: Queue<NotificationEmailJobData, any, string, NotificationEmailJobData, any, string, import("bullmq").RedisQueueBackend>;
//# sourceMappingURL=notification-email.queue.d.ts.map