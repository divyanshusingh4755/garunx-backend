import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { OutboxEvent } from "../models/outbox-event.model.js";
import { NotificationEventHandler } from "../events/notification-event.handler.js";
const PROCESSING_TIMEOUT_MS = 5 * 60 * 1000;
export const MAX_OUTBOX_ATTEMPTS = 10;
export class OutboxProcessorService {
    static workerId = `${hostname()}-${process.pid}`;
    static getRetryDelay(attempts) {
        // 10 sec 20 sec 40 sec 80 sec... Maximum 15 minutes.
        return Math.min(10_000 * Math.pow(2, Math.max(attempts - 1, 0)), 15 * 60 * 1000);
    }
    static async claimNextEvent() {
        const now = new Date();
        const staleBefore = new Date(now.getTime() - PROCESSING_TIMEOUT_MS);
        // A worker may die during the final attempt: explicitly dead-letter stale leases.
        await OutboxEvent.updateMany({
            attempts: { $gte: MAX_OUTBOX_ATTEMPTS },
            $or: [
                { status: { $in: ["FAILED", "PENDING"] } },
                {
                    status: "PROCESSING",
                    $or: [{ lockedAt: { $lte: staleBefore } }, { lockedAt: { $exists: false } }],
                },
            ],
        }, {
            $set: { status: "DEAD_LETTER", error: "OUTBOX_ATTEMPTS_EXHAUSTED" },
            $unset: { lockedAt: "", lockedBy: "", nextRetryAt: "" },
        });
        const claim = this.workerId + "-" + randomUUID();
        return OutboxEvent.findOneAndUpdate({
            $or: [
                // New events.
                { status: "PENDING", attempts: { $lt: MAX_OUTBOX_ATTEMPTS } },
                // Failed event whose retry time has arrived.
                {
                    status: "FAILED",
                    attempts: { $lt: MAX_OUTBOX_ATTEMPTS },
                    $or: [{ nextRetryAt: { $lte: now } }, { nextRetryAt: { $exists: false } }],
                },
                // PROCESSING event whose worker probably died.
                {
                    status: "PROCESSING",
                    attempts: { $lt: MAX_OUTBOX_ATTEMPTS },
                    $or: [{ lockedAt: { $lte: staleBefore } }, { lockedAt: { $exists: false } }],
                },
            ],
        }, {
            $set: { status: "PROCESSING", lockedAt: now, lockedBy: claim, lastAttemptAt: now },
            $inc: { attempts: 1 },
            $unset: { nextRetryAt: "", error: "" },
        }, { new: true, sort: { createdAt: 1 } });
    }
    static async processOne() {
        const event = await this.claimNextEvent();
        if (!event) {
            return { processed: false };
        }
        const claim = event.lockedBy;
        if (!claim)
            throw new Error("Missing outbox lease");
        const heartbeat = setInterval(() => {
            void OutboxEvent.updateOne({ _id: event._id, status: "PROCESSING", lockedBy: claim }, { $set: { lockedAt: new Date() } }).catch(() => { });
        }, 30_000);
        heartbeat.unref?.();
        try {
            await NotificationEventHandler.handle({
                eventId: event.eventId,
                eventType: event.eventType,
                aggregateId: event.aggregateId,
                payload: event.payload,
                attempt: event.attempts,
            });
            await OutboxEvent.updateOne({ _id: event._id, status: "PROCESSING", lockedBy: claim }, {
                $set: { status: "PROCESSED", processedAt: new Date() },
                $unset: { lockedAt: "", lockedBy: "", nextRetryAt: "", error: "" },
            });
            return { processed: true, success: true, eventId: event.eventId };
        }
        catch (error) {
            const description = error instanceof Error ? error.message : "";
            const errorMessage = description.includes("Notification template not found")
                ? "TEMPLATE_MISSING_OR_INACTIVE"
                : description.includes("notification template variables")
                    ? "TEMPLATE_VARIABLES_MISSING"
                    : description.includes("notification template preference")
                        ? "TEMPLATE_POLICY_INVALID"
                        : "OUTBOX_HANDLER_FAILED";
            const attempts = event.attempts;
            const retryDelay = this.getRetryDelay(attempts);
            await OutboxEvent.updateOne({ _id: event._id, lockedBy: claim }, {
                $set: {
                    status: attempts >= MAX_OUTBOX_ATTEMPTS ? "DEAD_LETTER" : "FAILED",
                    error: errorMessage,
                    ...(attempts < MAX_OUTBOX_ATTEMPTS
                        ? { nextRetryAt: new Date(Date.now() + retryDelay) }
                        : {}),
                },
                $unset: { lockedAt: "", lockedBy: "" },
            });
            console.error("[OUTBOX] Event handler failed", event.eventType);
            return { processed: true, success: false, eventId: event.eventId, error: errorMessage };
        }
        finally {
            clearInterval(heartbeat);
        }
    }
}
//# sourceMappingURL=outbox-processor.service.js.map