import { createHash } from "node:crypto";
import { Notification } from "../models/notification.model.js";
import { EmailDeliveryState } from "../models/email-delivery-state.model.js";
import { notificationEmailQueue } from "../queues/notification-email.queue.js";
import { notificationPushQueue } from "../queues/notification-push.queue.js";
import { deliveryJobId, NotificationQueueService } from "./notification-queue.service.js";
const PENDING = ["PENDING", "RETRYING"];
const BATCH = 100;
/** Never blindly retry a finished BullMQ job. Restore acknowledged email state first. */
export async function recoverNotificationDeliveries(now = new Date()) {
    let processed = 0, failed = 0;
    const cutoff = new Date(+now - 2 * 60_000);
    for (const channel of ["email", "push"]) {
        const prefix = channel + "Delivery";
        const queue = channel === "email" ? notificationEmailQueue : notificationPushQueue;
        const records = await Notification.find({
            [prefix + ".status"]: { $in: PENDING },
            createdAt: { $lte: cutoff },
            $or: [{ [prefix + ".recoveryCheckedAt"]: { $exists: false } },
                { [prefix + ".recoveryCheckedAt"]: { $lte: cutoff } }],
        }).select("_id isDeleted emailDelivery.status emailDelivery.retryGeneration pushDelivery.status pushDelivery.retryGeneration")
            .sort({ [prefix + ".recoveryCheckedAt"]: 1, _id: 1 }).limit(BATCH).lean();
        for (const record of records) {
            const delivery = channel === "email" ? record.emailDelivery : record.pushDelivery;
            const generation = delivery.retryGeneration;
            const id = String(record._id);
            const scope = { _id: record._id, [prefix + ".status"]: { $in: PENDING },
                [prefix + ".retryGeneration"]: generation ?? { $exists: false } };
            try {
                if (channel === "email") {
                    const key = createHash("sha256").update("notification:" + id).digest("hex");
                    const acceptance = await EmailDeliveryState.findById(key).select("acceptedAt").lean();
                    if (acceptance?.acceptedAt) {
                        await Notification.updateOne(scope, { $set: {
                                "emailDelivery.status": "SENT", "emailDelivery.sentAt": acceptance.acceptedAt
                            },
                            $unset: { "emailDelivery.error": "", "emailDelivery.failedAt": "" } });
                        processed++;
                        continue;
                    }
                }
                if (channel === "push" && record.isDeleted) {
                    await Notification.updateOne(scope, { $set: { "pushDelivery.status": "SKIPPED",
                            "pushDelivery.skippedAt": now, "pushDelivery.error": "Notification deleted" } });
                    processed++;
                    continue;
                }
                const job = await queue.getJob(deliveryJobId(channel, id, generation));
                if (job) {
                    const state = await job.getState();
                    if (state === "failed" || state === "completed") {
                        await Notification.updateOne(scope, { $set: {
                                [prefix + ".status"]: "FAILED", [prefix + ".failedAt"]: now,
                                [prefix + ".error"]: state === "failed" ? "Queue attempts exhausted" : "Delivery result not persisted; review before retry"
                            } });
                    }
                }
                else if (delivery.status === "RETRYING" && !generation) {
                    // Legacy retries used timestamp IDs without persisting the ID. No safe automatic replay.
                    await Notification.updateOne(scope, { $set: { [prefix + ".status"]: "FAILED",
                            [prefix + ".failedAt"]: now, [prefix + ".error"]: "Legacy retry requires review" } });
                }
                else {
                    if (channel === "email")
                        await NotificationQueueService.enqueueEmail(id, generation);
                    else
                        await NotificationQueueService.enqueuePush(id, generation);
                }
                processed++;
            }
            catch {
                failed++;
            }
            finally {
                // Fair bounded scan: an unhealthy record cannot starve the rest of the queue.
                await Notification.updateOne(scope, { $set: { [prefix + ".recoveryCheckedAt"]: now } });
            }
        }
    }
    return { processed, failed };
}
//# sourceMappingURL=notification-recovery.service.js.map