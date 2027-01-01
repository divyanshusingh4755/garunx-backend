import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { BackgroundWorker } from "../models/background-health.model.js";
const instanceId = `${hostname()}-${process.pid}-${randomUUID()}`;
const HEARTBEAT_MS = 15_000;
export function trackWorker(name, getState) {
    let state = "STARTING";
    let completedCount = 0, failedCount = 0;
    let lastCycleAt, lastCompletedAt, lastFailedAt;
    let lastErrorCode;
    let stopped = false;
    let inflight;
    function persist() {
        if (inflight)
            return inflight;
        const now = new Date();
        const currentState = stopped ? "STOPPED" : getState ? getState() : state;
        inflight = BackgroundWorker.updateOne({ _id: `${name}:${instanceId}` }, { $set: {
                name, instanceId, state: currentState, heartbeatAt: now,
                expiresAt: new Date(+now + 7 * 86400_000), completedCount, failedCount,
                ...(lastCycleAt ? { lastCycleAt } : {}), ...(lastCompletedAt ? { lastCompletedAt } : {}),
                ...(lastFailedAt ? { lastFailedAt } : {}), ...(lastErrorCode ? { lastErrorCode } : {}),
            } }, { upsert: true }).then(() => undefined).catch(() => console.error("[BACKGROUND] Worker heartbeat failed:", name))
            .finally(() => { inflight = undefined; });
        return inflight;
    }
    const interval = setInterval(() => { void persist(); }, HEARTBEAT_MS);
    interval.unref();
    void persist();
    return {
        cycle(completed, failed) {
            if (stopped)
                return;
            lastCycleAt = new Date();
            state = "READY";
            completedCount += completed;
            failedCount += failed;
            if (completed)
                lastCompletedAt = lastCycleAt;
            if (failed) {
                lastFailedAt = lastCycleAt;
                lastErrorCode = "ITEM_FAILURES";
            }
        },
        completed() { completedCount++; lastCompletedAt = new Date(); },
        failed() { failedCount++; lastFailedAt = new Date(); lastErrorCode = "JOB_FAILED"; },
        error() { state = "DEGRADED"; lastFailedAt = new Date(); lastErrorCode = "WORKER_ERROR"; },
        async stop() {
            stopped = true;
            clearInterval(interval);
            await inflight;
            await persist();
        },
    };
}
export function trackBullWorker(name, worker) {
    const connection = worker;
    let client;
    let ready = false;
    const clientPromise = connection.backend?.client ?? connection.client;
    if (clientPromise)
        void clientPromise.then(value => { client = value; }).catch(() => { });
    worker.on("ready", () => { ready = true; });
    worker.on("error", () => { ready = false; });
    worker.on("closed", () => { ready = false; });
    void worker.waitUntilReady().then(() => { ready = true; }).catch(() => { ready = false; });
    const tracker = trackWorker(name, () => {
        if (worker.isPaused() || !worker.isRunning())
            return "DEGRADED";
        const connected = client?.status != null ? client.status === "ready" :
            client?.isReady != null ? client.isReady : ready;
        return connected ? "READY" : "DEGRADED";
    });
    worker.on("completed", tracker.completed);
    worker.on("failed", tracker.failed);
    worker.on("error", tracker.error);
    return tracker;
}
//# sourceMappingURL=worker-health.js.map