import { randomUUID } from "node:crypto";
import { BackgroundJob } from "../models/background-health.model.js";
const LEASE_MS = 120_000;
const HEARTBEAT_MS = 20_000;
export function numericCounts(result) {
    if (typeof result !== "object" || result === null)
        return {};
    return Object.fromEntries(Object.entries(result).filter(([key, value]) => /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) &&
        typeof value === "number" && Number.isFinite(value) && value >= 0));
}
export async function runManagedJob(definition, work) {
    const { name, intervalMs } = definition;
    const token = randomUUID();
    const startedAt = new Date();
    const slot = Math.floor(+startedAt / intervalMs);
    // _id is MongoDB's unique index. A competing upsert produces duplicate-key rather
    // than opening a second lease. A crash permits recovery after lease expiry.
    try {
        const claimed = await BackgroundJob.findOneAndUpdate({ _id: name, $and: [
                { $or: [{ leaseExpiresAt: { $lte: startedAt } }, { leaseExpiresAt: { $exists: false } }] },
                { $or: [{ lastSlot: { $lt: slot } }, { lastSlot: { $exists: false } }] },
            ] }, { $set: { intervalMs, lastSlot: slot, leaseToken: token, leaseExpiresAt: new Date(+startedAt + LEASE_MS),
                lastStartedAt: startedAt, lastHeartbeatAt: startedAt, lastStatus: "RUNNING" } }, { upsert: true, new: true });
        if (!claimed)
            return;
    }
    catch (error) {
        if (error.code !== 11000)
            console.error("[BACKGROUND] Could not acquire lease:", name);
        return;
    }
    let leaseLost = false;
    let renewing = false;
    const heartbeat = setInterval(() => {
        if (renewing)
            return;
        renewing = true;
        const now = new Date();
        void BackgroundJob.updateOne({ _id: name, leaseToken: token, leaseExpiresAt: { $gt: now } }, { $set: { lastHeartbeatAt: now, leaseExpiresAt: new Date(+now + LEASE_MS) } }).then((result) => { if (!result.matchedCount)
            leaseLost = true; })
            .catch(() => { console.error("[BACKGROUND] Lease renewal failed:", name); })
            .finally(() => { renewing = false; });
    }, HEARTBEAT_MS);
    heartbeat.unref();
    let counts = {};
    let status = "SUCCESS";
    try {
        counts = numericCounts(await work());
        if ((counts.failed ?? 0) > 0 || (counts.errors ?? 0) > 0)
            status = "PARTIAL_FAILURE";
    }
    catch {
        status = "FAILED";
        console.error("[BACKGROUND] Job failed:", name);
    }
    finally {
        clearInterval(heartbeat);
    }
    const finishedAt = new Date();
    if (leaseLost) {
        console.error("[BACKGROUND] Lease lost before completion:", name);
        return;
    }
    const errorCode = status === "SUCCESS" ? undefined : status === "FAILED" ? "JOB_FAILED" : "ITEM_FAILURES";
    try {
        const result = await BackgroundJob.updateOne({ _id: name, leaseToken: token }, {
            $set: { lastFinishedAt: finishedAt, lastStatus: status,
                ...(status === "SUCCESS" ? { lastSuccessAt: finishedAt } : { lastErrorCode: errorCode }) },
            $unset: { leaseToken: "", leaseExpiresAt: "", ...(status === "SUCCESS" ? { lastErrorCode: "" } : {}) },
            $inc: { runCount: 1, successCount: status === "SUCCESS" ? 1 : 0, failureCount: status === "SUCCESS" ? 0 : 1 },
            $push: { recentRuns: { $each: [{ startedAt, finishedAt, durationMs: +finishedAt - +startedAt,
                            status, counts, ...(errorCode ? { errorCode } : {}) }], $slice: -50 } },
        });
        if (!result.matchedCount)
            console.error("[BACKGROUND] Completion lease changed:", name);
    }
    catch {
        console.error("[BACKGROUND] Could not record completion:", name);
    }
}
//# sourceMappingURL=run-job.js.map