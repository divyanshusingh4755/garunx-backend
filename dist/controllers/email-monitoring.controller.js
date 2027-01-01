import { OutboxEvent } from "../models/outbox-event.model.js";
import { Types } from "mongoose";
import { escapeRegex } from "../utils/escapeRegex.js";
import { EmailDeliveryLog } from "../models/email-delivery-log.model.js";
import { Notification } from "../models/notification.model.js";
import { notificationEmailQueue } from "../queues/notification-email.queue.js";
import { EmailService } from "../utils/sendEmail.js";
import { safeFailureCode, safeQueueJobId, } from "../utils/emailAuditPolicy.js";
const LOG_FIELDS = "_id kind source status notificationId referenceId templateCode attempt maxAttempts finalAttempt errorCode startedAt finishedAt acceptedAt durationMs";
const pageParams = (req) => ({
    page: Number(req.query.page ?? 1),
    limit: Number(req.query.limit ?? 20),
});
const fail = (res) => res.status(503).json({ success: false, message: "Email monitoring is temporarily unavailable" });
const pagination = (page, limit, total) => ({
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
});
const buildEmailMonitoringSearchFilter = (searchTerm, scope) => {
    const normalizedSearchTerm = searchTerm.trim();
    if (!normalizedSearchTerm) {
        return null;
    }
    const enumRegex = new RegExp(escapeRegex(normalizedSearchTerm.replace(/\s+/g, "_")), "i");
    const conditions = [
        {
            templateCode: enumRegex,
        },
    ];
    if (scope === "LOGS") {
        conditions.push({
            kind: enumRegex,
        }, {
            source: enumRegex,
        }, {
            status: enumRegex,
        }, {
            errorCode: enumRegex,
        });
    }
    if (scope === "FAILURES") {
        conditions.push({
            recipientRole: enumRegex,
        }, {
            "emailDelivery.status": enumRegex,
        });
    }
    // ObjectId fields must use exact equality.
    if (/^[a-fA-F0-9]{24}$/.test(normalizedSearchTerm)) {
        const objectId = new Types.ObjectId(normalizedSearchTerm);
        conditions.push({
            _id: objectId,
        }, {
            referenceId: objectId,
        });
        if (scope === "LOGS") {
            conditions.push({
                notificationId: objectId,
            });
        }
    }
    return {
        $or: conditions,
    };
};
export async function getEmailLogs(req, res) {
    try {
        const { page, limit } = pageParams(req);
        const searchTerm = typeof req.query.searchTerm === "string" ? req.query.searchTerm.trim() : "";
        if (searchTerm.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search term cannot exceed 100 characters",
            });
        }
        const filter = {
            startedAt: {
                $gte: new Date(Date.now() - Number(req.query.days ?? 7) * 86400000),
            },
            ...(req.query.status && {
                status: req.query.status,
            }),
            ...(req.query.kind && {
                kind: req.query.kind,
            }),
            ...(req.query.notificationId && {
                notificationId: req.query.notificationId,
            }),
            ...(req.query.templateCode && {
                templateCode: req.query.templateCode,
            }),
        };
        const searchFilter = buildEmailMonitoringSearchFilter(searchTerm, "LOGS");
        if (searchFilter) {
            filter.$and = [searchFilter];
        }
        const [logs, total] = await Promise.all([
            EmailDeliveryLog.find(filter)
                .select(LOG_FIELDS)
                .sort({
                startedAt: -1,
                _id: -1,
            })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            EmailDeliveryLog.countDocuments(filter),
        ]);
        return res.json({
            success: true,
            data: {
                logs,
                pagination: pagination(page, limit, total),
            },
        });
    }
    catch {
        return fail(res);
    }
}
export async function getEmailFailures(req, res) {
    try {
        const { page, limit } = pageParams(req);
        const searchTerm = typeof req.query.searchTerm === "string" ? req.query.searchTerm.trim() : "";
        if (searchTerm.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search term cannot exceed 100 characters",
            });
        }
        const filter = {
            isDeleted: false,
            "emailDelivery.status": "FAILED",
        };
        const searchFilter = buildEmailMonitoringSearchFilter(searchTerm, "FAILURES");
        if (searchFilter) {
            filter.$and = [searchFilter];
        }
        const [rows, total] = await Promise.all([
            Notification.find(filter)
                .select("_id templateCode referenceId recipientRole emailDelivery.status emailDelivery.failedAt updatedAt")
                .sort({
                "emailDelivery.failedAt": -1,
                _id: -1,
            })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Notification.countDocuments(filter),
        ]);
        return res.json({
            success: true,
            data: {
                notifications: rows,
                pagination: pagination(page, limit, total),
            },
        });
    }
    catch {
        return fail(res);
    }
}
let lastCheck;
let inFlight;
async function checkSMTP() {
    if (lastCheck && Date.now() - lastCheck.checkedAt.getTime() < 60000)
        return lastCheck;
    if (!inFlight) {
        inFlight = (async () => {
            try {
                await EmailService.verify();
                return (lastCheck = { status: "AVAILABLE", checkedAt: new Date() });
            }
            catch (error) {
                return (lastCheck = {
                    status: "UNAVAILABLE",
                    checkedAt: new Date(),
                    errorCode: safeFailureCode(error),
                });
            }
        })().finally(() => {
            inFlight = undefined;
        });
    }
    return inFlight;
}
export async function verifyEmailSMTP(_req, res) {
    const result = await checkSMTP();
    return res
        .status(result.status === "AVAILABLE" ? 200 : 503)
        .json({ success: result.status === "AVAILABLE", data: result });
}
async function queueHealth() {
    let timer;
    try {
        const counts = await Promise.race([
            notificationEmailQueue.getJobCounts("waiting", "active", "delayed", "failed", "completed"),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error("Queue timeout")), 3000);
            }),
        ]);
        return { status: "AVAILABLE", counts };
    }
    catch {
        return { status: "UNAVAILABLE" };
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
export async function getEmailHealth(_req, res) {
    try {
        const now = Date.now(), since = new Date(now - 86400000), staleBefore = new Date(now - 300000);
        const [statuses, staleAttempts, staleNotifications, queue] = await Promise.all([
            EmailDeliveryLog.aggregate([
                { $match: { startedAt: { $gte: since } } },
                { $group: { _id: "$status", count: { $sum: 1 } } },
            ]),
            EmailDeliveryLog.countDocuments({ status: "PROCESSING", startedAt: { $lt: staleBefore } }),
            Notification.countDocuments({
                isDeleted: false,
                "emailDelivery.status": { $in: ["PENDING", "RETRYING"] },
                updatedAt: { $lt: staleBefore },
            }),
            queueHealth(),
        ]);
        const attempts = Object.fromEntries(["PROCESSING", "SMTP_ACCEPTED", "FAILED", "SKIPPED", "UNKNOWN"].map((status) => [status, 0]));
        for (const item of statuses)
            if (Object.hasOwn(attempts, item._id))
                attempts[item._id] = item.count;
        return res.json({
            success: true,
            data: {
                windowHours: 24,
                since,
                attempts,
                staleAttempts,
                staleNotifications,
                staleAfterMinutes: 5,
                queue,
                smtp: lastCheck ?? { status: "NOT_CHECKED" },
                checkedAt: new Date(now),
            },
        });
    }
    catch {
        return fail(res);
    }
}
const EXTERNAL_KINDS = {
    ADMIN_APPLICATION: "admin-application",
    BOOKING_BENEFICIARY: "booking-beneficiary",
    FAMILY_TREE_INVITATION: "family-tree-invitation",
};
export async function retryExternalEmail(req, res) {
    try {
        const id = req.params.id;
        if (typeof id !== "string" || !Types.ObjectId.isValid(id))
            return res.status(400).json({ success: false, message: "Invalid log ID" });
        const log = await EmailDeliveryLog.findOne({
            _id: new Types.ObjectId(id),
            source: "QUEUE",
            status: "FAILED",
            finalAttempt: true,
            startedAt: { $gte: new Date(Date.now() - 7 * 86400000) },
            kind: { $in: Object.keys(EXTERNAL_KINDS) },
        })
            .select("kind +queueJobId")
            .lean();
        const jobId = safeQueueJobId(log?.queueJobId);
        if (!log || !jobId)
            return res
                .status(409)
                .json({ success: false, message: "Email attempt is not eligible for external retry" });
        // Phase 6C external email requests are persisted as outbox events. Keep legacy BullMQ retry for old records.
        const eventId = "EMAIL.EXTERNAL_REQUESTED:" + jobId;
        const retry = await OutboxEvent.findOneAndUpdate({ eventId, eventType: "EMAIL.EXTERNAL_REQUESTED", status: "DEAD_LETTER" }, {
            $set: { status: "PENDING", attempts: 0 },
            $unset: { error: "", lockedBy: "", lockedAt: "", nextRetryAt: "" },
        }, { new: true })
            .select("_id")
            .lean();
        if (retry)
            return res.json({ success: true, data: { queued: true, source: "OUTBOX" } });
        if (await OutboxEvent.exists({ eventId }))
            return res
                .status(409)
                .json({ success: false, message: "External email event is not dead-lettered" });
        const job = await notificationEmailQueue.getJob(jobId);
        if (!job ||
            job.data.kind !== EXTERNAL_KINDS[log.kind] ||
            (await job.getState()) !== "failed") {
            return res
                .status(409)
                .json({ success: false, message: "Original failed email job is no longer available" });
        }
        // BullMQ atomically moves a failed job; no new payload, recipient or OTP is accepted from the API.
        await job.retry("failed");
        return res.json({ success: true, data: { queued: true } });
    }
    catch {
        return fail(res);
    }
}
//# sourceMappingURL=email-monitoring.controller.js.map