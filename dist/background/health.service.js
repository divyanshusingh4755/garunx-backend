import { BackgroundJob, BackgroundWorker } from "../models/background-health.model.js";
import { BACKGROUND_JOBS, WORKER_NAMES } from "./job-definitions.js";
import { OutboxEvent } from "../models/outbox-event.model.js";
// Used by the operational dashboard without also querying worker/outbox health.
export async function getCronHealth(now = Date.now()) {
    const jobs = await BackgroundJob.find({
        _id: { $in: Object.values(BACKGROUND_JOBS).map((job) => job.name) },
    })
        .select("-leaseToken")
        .maxTimeMS(10000)
        .lean();
    const cron = Object.values(BACKGROUND_JOBS).map((definition) => {
        const record = jobs.find((item) => item._id === definition.name);
        const status = !record
            ? "NOT_OBSERVED"
            : record.lastStatus === "RUNNING"
                ? record.leaseExpiresAt && +record.leaseExpiresAt > now
                    ? "RUNNING"
                    : "STALE"
                : !record.lastFinishedAt ||
                    now - +record.lastFinishedAt > definition.intervalMs * 2 + 60_000
                    ? "STALE"
                    : record.lastStatus === "SUCCESS"
                        ? "HEALTHY"
                        : "DEGRADED";
        return {
            name: definition.name,
            intervalMs: definition.intervalMs,
            health: status,
            lastStatus: record?.lastStatus ?? null,
            lastStartedAt: record?.lastStartedAt ?? null,
            lastFinishedAt: record?.lastFinishedAt ?? null,
            lastSuccessAt: record?.lastSuccessAt ?? null,
            lastHeartbeatAt: record?.lastHeartbeatAt ?? null,
            lastErrorCode: record?.lastErrorCode ?? null,
            runCount: record?.runCount ?? 0,
            successCount: record?.successCount ?? 0,
            failureCount: record?.failureCount ?? 0,
            recentRuns: record?.recentRuns ?? [],
        };
    });
    return cron;
}
export async function getBackgroundHealth() {
    const now = Date.now();
    const [cron, workers, outboxPending, outboxExhausted] = await Promise.all([
        getCronHealth(now),
        BackgroundWorker.find({ name: { $in: [...WORKER_NAMES] } })
            .select("-expiresAt")
            .maxTimeMS(10000)
            .lean(),
        OutboxEvent.countDocuments({
            status: { $in: ["PENDING", "FAILED", "PROCESSING"] },
            attempts: { $lt: 10 },
        }).maxTimeMS(10000),
        OutboxEvent.countDocuments({
            $or: [
                { status: "DEAD_LETTER" },
                { status: { $in: ["FAILED", "PROCESSING"] }, attempts: { $gte: 10 } },
            ],
        }).maxTimeMS(10000),
    ]);
    const workerHealth = WORKER_NAMES.map((name) => {
        const instances = workers
            .filter((item) => item.name === name)
            .map((item) => ({
            state: item.state === "STOPPED"
                ? "STOPPED"
                : !item.heartbeatAt || now - +item.heartbeatAt > 60_000
                    ? "STALE"
                    : name === "outbox" && (!item.lastCycleAt || now - +item.lastCycleAt > 60_000)
                        ? "STALE"
                        : item.state,
            heartbeatAt: item.heartbeatAt,
            lastCycleAt: item.lastCycleAt,
            lastCompletedAt: item.lastCompletedAt,
            lastFailedAt: item.lastFailedAt,
            lastErrorCode: item.lastErrorCode,
            completedCount: item.completedCount,
            failedCount: item.failedCount,
        }));
        return {
            name,
            health: instances.some((item) => item.state === "READY")
                ? "READY"
                : instances.length
                    ? "DEGRADED"
                    : "NOT_OBSERVED",
            instances,
        };
    });
    return {
        checkedAt: new Date(now),
        cron,
        workers: workerHealth,
        outbox: { pendingOrRetryable: outboxPending, exhaustedOrFinalAttempt: outboxExhausted },
    };
}
//# sourceMappingURL=health.service.js.map