import { Notification } from "../models/notification.model.js";
import { deliveryJobId } from "../services/notification-queue.service.js";
import { Worker } from "bullmq";
import { redisWorkerConnection } from "../config/redis.js";
import { NOTIFICATION_QUEUE_NAMES } from "../queues/notification-queue.constants.js";
import type { NotificationPushJobData } from "../queues/notification-push.queue.js";
import { NotificationService } from "../services/notification.service.js";

export const notificationPushWorker = new Worker<NotificationPushJobData>(
  NOTIFICATION_QUEUE_NAMES.PUSH,
  async (job) => {
    try {
      const record = await Notification.findById(job.data.notificationId)
        .select("pushDelivery.retryGeneration")
        .lean();
      if (
        record?.pushDelivery.retryGeneration &&
        job.id !==
          deliveryJobId("push", job.data.notificationId, record.pushDelivery.retryGeneration)
      )
        return { skipped: true, reason: "STALE_JOB_GENERATION" };
      return await NotificationService.deliverPush(job.data.notificationId);
    } catch (error) {
      const maxAttempts = Number(job.opts.attempts ?? 1);
      const currentAttempt = job.attemptsMade + 1;

      if (currentAttempt >= maxAttempts) {
        await NotificationService.markPushDeliveryFailed(job.data.notificationId, error);
      }
      throw new Error("Push delivery failed");
    }
  },
  { connection: redisWorkerConnection, concurrency: 10 },
);

notificationPushWorker.on("completed", (job) => {
  console.log(`[NOTIFICATION PUSH] Completed: ${job.id}`);
});
notificationPushWorker.on("failed", (job, error) => {
  console.error("[NOTIFICATION PUSH] Job failed");
});
notificationPushWorker.on("error", (error) => {
  console.error("[NOTIFICATION PUSH] Worker error");
});
