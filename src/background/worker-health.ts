import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { Worker } from "bullmq";
import { BackgroundWorker } from "../models/background-health.model.js";
import type { WorkerName } from "./job-definitions.js";

const instanceId = `${hostname()}-${process.pid}-${randomUUID()}`;
const HEARTBEAT_MS = 15_000;
type WorkerState = "STARTING" | "READY" | "DEGRADED" | "STOPPED";

export function trackWorker(name: WorkerName, getState?: () => WorkerState) {
  let state: WorkerState = "STARTING";
  let completedCount = 0, failedCount = 0;
  let lastCycleAt: Date | undefined, lastCompletedAt: Date | undefined, lastFailedAt: Date | undefined;
  let lastErrorCode: string | undefined;
  let stopped = false;
  let inflight: Promise<void> | undefined;
  function persist() {
    if (inflight) return inflight;
    const now = new Date();
    const currentState = stopped ? "STOPPED" : getState ? getState() : state;
    inflight = BackgroundWorker.updateOne(
      { _id: `${name}:${instanceId}` },
      { $set: {
        name, instanceId, state: currentState, heartbeatAt: now,
        expiresAt: new Date(+now + 7 * 86400_000), completedCount, failedCount,
        ...(lastCycleAt ? { lastCycleAt } : {}), ...(lastCompletedAt ? { lastCompletedAt } : {}),
        ...(lastFailedAt ? { lastFailedAt } : {}), ...(lastErrorCode ? { lastErrorCode } : {}),
      } },
      { upsert: true },
    ).then(() => undefined).catch(() => console.error("[BACKGROUND] Worker heartbeat failed:", name))
      .finally(() => { inflight = undefined; });
    return inflight;
  }

  const interval = setInterval(() => { void persist(); }, HEARTBEAT_MS);
  interval.unref();
  void persist();
  return {
    cycle(completed: number, failed: number) {
      if (stopped) return;
      lastCycleAt = new Date();
      state = "READY";
      completedCount += completed;
      failedCount += failed;
      if (completed) lastCompletedAt = lastCycleAt;
      if (failed) { lastFailedAt = lastCycleAt; lastErrorCode = "ITEM_FAILURES"; }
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

export function trackBullWorker(name: WorkerName, worker: Worker<any, any, any>) {
  // BullMQ 5 exposes client on the worker; newer versions expose it
  // through the Redis backend. Keep readiness reporting compatible with both.
  type RedisState = { status?: string; isReady?: boolean };
  const connection = worker as unknown as { client?: Promise<RedisState>; backend?: { client?: Promise<RedisState> } };
  let client: RedisState | undefined;
  let ready = false;
  const clientPromise = connection.backend?.client ?? connection.client;
  if (clientPromise) void clientPromise.then(value => { client = value; }).catch(() => {});
  worker.on("ready", () => { ready = true; });
  worker.on("error", () => { ready = false; });
  worker.on("closed", () => { ready = false; });
  void worker.waitUntilReady().then(() => { ready = true; }).catch(() => { ready = false; });
  const tracker = trackWorker(name, () => {
    if (worker.isPaused() || !worker.isRunning()) return "DEGRADED";
    const connected = client?.status != null ? client.status === "ready" :
      client?.isReady != null ? client.isReady : ready;
    return connected ? "READY" : "DEGRADED";
  });
  worker.on("completed", tracker.completed);
  worker.on("failed", tracker.failed);
  worker.on("error", tracker.error);
  return tracker;
}
