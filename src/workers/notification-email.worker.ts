import { deliverExternalEmail } from "../services/external-notification-delivery.service.js";
import { Notification } from "../models/notification.model.js";
import { deliveryJobId } from "../services/notification-queue.service.js";
import { Worker } from "bullmq";
import { redisWorkerConnection } from "../config/redis.js";
import { NOTIFICATION_QUEUE_NAMES } from "../queues/notification-queue.constants.js";
import type { NotificationEmailJobData } from "../queues/notification-email.queue.js";
import { NotificationService } from "../services/notification.service.js";
import {
  runQueuedEmail,
  EmailDeliveryBusyError,
} from "../services/email-delivery-audit.service.js";
import { safeFailureCode, type EmailLogKind } from "../utils/emailAuditPolicy.js";

export const notificationEmailWorker = new Worker<NotificationEmailJobData>(
  NOTIFICATION_QUEUE_NAMES.EMAIL,
  async (job) => {
    const data = job.data;
    const notificationId = "notificationId" in data ? data.notificationId : undefined;
    const kind: EmailLogKind =
      data.kind === "family-tree-invitation"
        ? "FAMILY_TREE_INVITATION"
        : data.kind === "booking-beneficiary"
          ? "BOOKING_BENEFICIARY"
          : data.kind === "admin-application"
            ? "ADMIN_APPLICATION"
            : "NOTIFICATION";
    const maxAttempts = Number(job.opts.attempts ?? 1);
    const attempt = job.attemptsMade + 1;
    if (!job.id) throw new Error("Email job ID missing");
    let confirmedAcceptance = false;
    try {
      const record = notificationId
        ? await Notification.findById(notificationId)
            .select("templateCode referenceId emailDelivery.retryGeneration")
            .lean()
        : null;
      if (
        record?.emailDelivery.retryGeneration &&
        notificationId &&
        job.id !== deliveryJobId("email", notificationId, record.emailDelivery.retryGeneration)
      )
        return { skipped: true, reason: "STALE_JOB_GENERATION" };
      const result = await runQueuedEmail(
        {
          kind,
          notificationId,
          jobId: job.id,
          attempt,
          maxAttempts,
          referenceId:
            record?.referenceId?.toString() ??
            ("bookingId" in data
              ? data.bookingId
              : "requestId" in data
                ? data.requestId
                : "applicationId" in data
                  ? data.applicationId
                  : undefined),
          templateCode: record?.templateCode ?? undefined,
        },
        async () => {
          if (
            data.kind === "family-tree-invitation" ||
            data.kind === "booking-beneficiary" ||
            data.kind === "admin-application"
          )
            return deliverExternalEmail(data, job.id);
          return NotificationService.deliverEmail(data.notificationId);
        },
        async (time) => {
          confirmedAcceptance = true;
          if (notificationId)
            await Notification.updateOne(
              { _id: notificationId, "emailDelivery.status": { $nin: ["SENT", "NOT_REQUESTED"] } },
              {
                $set: { "emailDelivery.status": "SENT", "emailDelivery.sentAt": time },
                $unset: { "emailDelivery.error": "", "emailDelivery.failedAt": "" },
              },
            );
        },
      );
      return { skipped: "skipped" in result && result.skipped === true };
    } catch (error) {
      if (
        notificationId &&
        !confirmedAcceptance &&
        !(error instanceof EmailDeliveryBusyError) &&
        attempt >= maxAttempts
      ) {
        try {
          await NotificationService.markEmailDeliveryFailed(
            notificationId,
            new Error("Email delivery failed: " + safeFailureCode(error)),
          );
        } catch {
          console.error("[NOTIFICATION EMAIL] Could not persist failure status");
        }
      }
      // BullMQ retains failure reasons; never persist raw SMTP/DB exception messages.
      throw new Error("Email job failed: " + safeFailureCode(error));
    }
  },
  { connection: redisWorkerConnection, concurrency: 10 },
);

notificationEmailWorker.on("completed", () => {
  console.log("[NOTIFICATION EMAIL] Job completed");
});
notificationEmailWorker.on("failed", () => {
  console.error("[NOTIFICATION EMAIL] Job failed");
});
notificationEmailWorker.on("error", () => {
  console.error("[NOTIFICATION EMAIL] Worker error");
});
