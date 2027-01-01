import { notificationEmailQueue } from "../queues/notification-email.queue.js";
import { notificationPushQueue } from "../queues/notification-push.queue.js";
export function deliveryJobId(channel, notificationId, generation) {
    return generation
        ? `${channel}-retry-${notificationId}-${generation}`
        : `${channel}-${notificationId}`;
}
export class NotificationQueueService {
    static async enqueueEmail(notificationId, generation) {
        return notificationEmailQueue.add("send-email", { notificationId }, { jobId: deliveryJobId("email", notificationId, generation) });
    }
    static async enqueuePush(notificationId, generation) {
        return notificationPushQueue.add("send-push", { notificationId }, { jobId: deliveryJobId("push", notificationId, generation) });
    }
    static async enqueueEmailRetry(notificationId, generation) {
        return this.enqueueEmail(notificationId, generation);
    }
    static async enqueuePushRetry(notificationId, generation) {
        return this.enqueuePush(notificationId, generation);
    }
}
//# sourceMappingURL=notification-queue.service.js.map