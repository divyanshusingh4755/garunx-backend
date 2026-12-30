import type { BeneficiaryEvent } from "../utils/bookingEmail.js";
import { Queue } from "bullmq";
export type NotificationEmailJobData =
  | {
      kind?: "notification";
      notificationId: string;
    }
  | {
      kind: "admin-application";
      applicationId: string;
      event: "submitted" | "approved" | "rejected";
    }
  | {
      kind: "booking-beneficiary";
      bookingId: string;
      event: BeneficiaryEvent;
      recipientHash: string;
      expectedTime?: number;
    }
  | {
      kind: "family-tree-invitation";
      requestId: string;
      recipientHash: string;
    };
export declare const notificationEmailQueue: Queue<
  NotificationEmailJobData,
  any,
  string,
  NotificationEmailJobData,
  any,
  string,
  import("bullmq").RedisQueueBackend
>;
//# sourceMappingURL=notification-email.queue.d.ts.map
