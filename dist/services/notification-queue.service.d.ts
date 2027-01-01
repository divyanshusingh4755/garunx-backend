export type DeliveryChannel = "email" | "push";
export declare function deliveryJobId(channel: DeliveryChannel, notificationId: string, generation?: number): string;
export declare class NotificationQueueService {
    static enqueueEmail(notificationId: string, generation?: number): Promise<import("bullmq").Job<import("../queues/notification-email.queue.js").NotificationEmailJobData, any, string>>;
    static enqueuePush(notificationId: string, generation?: number): Promise<import("bullmq").Job<import("../queues/notification-push.queue.js").NotificationPushJobData, any, string>>;
    static enqueueEmailRetry(notificationId: string, generation?: number): Promise<import("bullmq").Job<import("../queues/notification-email.queue.js").NotificationEmailJobData, any, string>>;
    static enqueuePushRetry(notificationId: string, generation?: number): Promise<import("bullmq").Job<import("../queues/notification-push.queue.js").NotificationPushJobData, any, string>>;
}
//# sourceMappingURL=notification-queue.service.d.ts.map