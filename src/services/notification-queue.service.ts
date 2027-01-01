import { notificationEmailQueue } from "../queues/notification-email.queue.js";
import { notificationPushQueue } from "../queues/notification-push.queue.js";

export type DeliveryChannel = "email" | "push";

export function deliveryJobId(
  channel: DeliveryChannel,
  notificationId: string,
  generation?: number,
) {
  return generation
    ? `${channel}-retry-${notificationId}-${generation}`
    : `${channel}-${notificationId}`;
}

export class NotificationQueueService {
  static async enqueueEmail(notificationId: string, generation?: number) {
    return notificationEmailQueue.add(
      "send-email",
      { notificationId },
      { jobId: deliveryJobId("email", notificationId, generation) },
    );
  }
  static async enqueuePush(notificationId: string, generation?: number) {
    return notificationPushQueue.add(
      "send-push",
      { notificationId },
      { jobId: deliveryJobId("push", notificationId, generation) },
    );
  }
  static async enqueueEmailRetry(notificationId: string, generation?: number) {
    return this.enqueueEmail(notificationId, generation);
  }
  static async enqueuePushRetry(notificationId: string, generation?: number) {
    return this.enqueuePush(notificationId, generation);
  }
}
