import { Worker } from "bullmq";
import { redisWorkerConnection } from "../config/redis.js";
import { NOTIFICATION_QUEUE_NAMES } from "../queues/notification-queue.constants.js";
import { deliverChatNotification } from "../services/chat-notification-delivery.service.js";
export const notificationChatPushWorker = new Worker(NOTIFICATION_QUEUE_NAMES.CHAT_PUSH, async (job) => {
    return deliverChatNotification(job.data.messageId, job.data.recipientId);
}, { connection: redisWorkerConnection, concurrency: 20 });
notificationChatPushWorker.on("completed", (job) => {
    console.log(`[CHAT PUSH] Completed: ${job.id}`);
});
notificationChatPushWorker.on("failed", (job, error) => {
    console.error(`[CHAT PUSH] Failed: ${job?.id}`, error.message);
});
notificationChatPushWorker.on("error", (error) => {
    console.error("[CHAT PUSH] Worker error:", error);
});
//# sourceMappingURL=notification-chat-push.worker.js.map