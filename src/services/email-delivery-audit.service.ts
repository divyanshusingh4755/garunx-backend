import mongoose from "mongoose";
import { randomUUID, createHash } from "node:crypto";
import { EmailDeliveryLog } from "../models/email-delivery-log.model.js";
import { EmailDeliveryState } from "../models/email-delivery-state.model.js";
import { emailAuditContext, type EmailAuditContext } from "../utils/emailAuditContext.js";
import {
  expiryDate,
  retentionDays,
  safeId,
  safeQueueJobId,
  safeTemplateCode,
  type EmailLogKind,
  type EmailLogStatus,
  type EmailFailureCode,
} from "../utils/emailAuditPolicy.js";

const LEASE_MS = 300000;
const stateExpiry = () => expiryDate(Math.max(90, retentionDays()));
export class EmailDeliveryBusyError extends Error {
  readonly emailFailureCode = "DELIVERY_BUSY";
  constructor() {
    super("Email delivery already in progress");
  }
}
type QueueMeta = {
  kind: EmailLogKind;
  notificationId: string | undefined;
  referenceId: string | undefined;
  templateCode: string | undefined;
  jobId: string;
  attempt: number;
  maxAttempts: number;
};
type LogMeta = {
  kind: EmailLogKind;
  source: "DIRECT" | "QUEUE";
  notificationId?: string;
  referenceId?: string;
  templateCode?: string;
  queueJobId?: string;
  attempt?: number;
  maxAttempts?: number;
  finalAttempt?: boolean;
};
function logMeta(meta: QueueMeta): LogMeta {
  const notificationId = safeId(meta.notificationId);
  const referenceId = safeId(meta.referenceId);
  const templateCode = safeTemplateCode(meta.templateCode);
  const queueJobId = safeQueueJobId(meta.jobId);
  return {
    kind: meta.kind,
    source: "QUEUE",
    ...(notificationId && { notificationId }),
    ...(referenceId && { referenceId }),
    ...(templateCode && { templateCode }),
    ...(queueJobId && { queueJobId }),
    attempt: meta.attempt,
    maxAttempts: meta.maxAttempts,
    finalAttempt: meta.attempt >= meta.maxAttempts,
  };
}
function keyFor(meta: QueueMeta) {
  return createHash("sha256")
    .update(
      meta.kind === "NOTIFICATION" && meta.notificationId
        ? "notification:" + meta.notificationId
        : "queue:" + meta.jobId,
    )
    .digest("hex");
}
async function startLog(meta: LogMeta) {
  return EmailDeliveryLog.create({
    ...meta,
    status: "PROCESSING",
    startedAt: new Date(),
    expiresAt: expiryDate(retentionDays()),
  });
}
async function finishLog(
  id: string,
  startedAt: Date,
  status: EmailLogStatus,
  errorCode?: EmailFailureCode,
  acceptedAt?: Date,
) {
  try {
    await EmailDeliveryLog.updateOne(
      { _id: id },
      {
        $set: {
          status,
          finishedAt: new Date(),
          durationMs: Math.max(0, Date.now() - startedAt.getTime()),
          ...(errorCode && { errorCode }),
          ...(acceptedAt && { acceptedAt }),
        },
      },
    );
  } catch {
    console.error("[EMAIL AUDIT] Could not persist attempt outcome");
  }
}
async function acquire(
  key: string,
  token: string,
): Promise<{ acquired: true } | { acquired: false; acceptedAt?: Date }> {
  const now = new Date();
  try {
    const state = await EmailDeliveryState.findOneAndUpdate(
      { _id: key, acceptedAt: null, leaseUntil: { $lte: now } },
      {
        $set: {
          leaseToken: token,
          leaseUntil: new Date(now.getTime() + LEASE_MS),
          expiresAt: stateExpiry(),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    if (state?.leaseToken === token) return { acquired: true as const };
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
  const state = await EmailDeliveryState.findById(key).select("acceptedAt").lean();
  return state?.acceptedAt
    ? { acquired: false as const, acceptedAt: state.acceptedAt }
    : { acquired: false as const };
}
async function release(key: string, token: string, acceptedAt?: Date) {
  try {
    const result = await EmailDeliveryState.updateOne(
      { _id: key, leaseToken: token },
      {
        $set: {
          leaseUntil: new Date(),
          expiresAt: stateExpiry(),
          ...(acceptedAt && { acceptedAt }),
        },
        $unset: { leaseToken: "" },
      },
    );
    if (acceptedAt && result.matchedCount !== 1)
      console.error("[EMAIL AUDIT] Acceptance lease lost");
  } catch {
    console.error("[EMAIL AUDIT] Could not release delivery lease");
  }
}
export async function runQueuedEmail<T>(
  meta: QueueMeta,
  deliver: () => Promise<T>,
  reconcile: (time: Date) => Promise<void>,
): Promise<T | { skipped: true; reason: string }> {
  const key = keyFor(meta);
  const token = randomUUID();
  const lease = await acquire(key, token);
  if (!lease.acquired) {
    if (!lease.acceptedAt) {
      const log = await startLog(logMeta(meta));
      await finishLog(log._id.toString(), log.startedAt, "SKIPPED", "DELIVERY_BUSY");
      throw new EmailDeliveryBusyError();
    }
    // SMTP was accepted on a previous attempt, even if notification state persistence failed.
    await reconcile(lease.acceptedAt);
    const log = await startLog(logMeta(meta));
    await finishLog(log._id.toString(), log.startedAt, "SKIPPED", "ALREADY_ACCEPTED");
    return { skipped: true, reason: "ALREADY_ACCEPTED" };
  }
  const context: EmailAuditContext = {
    onAccepted: async (time) => {
      // Persist acceptance immediately, before downstream notification status updates.
      const result = await EmailDeliveryState.updateOne(
        { _id: key, leaseToken: token },
        { $set: { acceptedAt: time, expiresAt: stateExpiry() } },
      );
      if (result.matchedCount !== 1) throw new Error("Acceptance lease lost");
    },
  };
  let renewing = false;
  const heartbeat = setInterval(async () => {
    if (renewing || context.acceptedAt) return;
    renewing = true;
    try {
      await EmailDeliveryState.updateOne(
        { _id: key, leaseToken: token },
        { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } },
      );
    } catch {
      console.error("[EMAIL AUDIT] Could not renew delivery lease");
    } finally {
      renewing = false;
    }
  }, 30000);
  heartbeat.unref();
  try {
    const log = await startLog(logMeta(meta));
    try {
      const result = await emailAuditContext.run(context, deliver);
      if (context.acceptedAt)
        await finishLog(
          log._id.toString(),
          log.startedAt,
          "SMTP_ACCEPTED",
          undefined,
          context.acceptedAt,
        );
      else await finishLog(log._id.toString(), log.startedAt, "SKIPPED", "STALE_OR_INELIGIBLE");
      return result;
    } catch (error) {
      if (context.acceptedAt) {
        // Do not resend after SMTP accepted, even when status persistence failed.
        await finishLog(
          log._id.toString(),
          log.startedAt,
          "SMTP_ACCEPTED",
          undefined,
          context.acceptedAt,
        );
        await reconcile(context.acceptedAt);
        return { skipped: true, reason: "ALREADY_ACCEPTED" };
      }
      await finishLog(
        log._id.toString(),
        log.startedAt,
        "FAILED",
        context.failureCode ?? "PROCESSING_FAILED",
      );
      throw error;
    }
  } finally {
    clearInterval(heartbeat);
    await release(key, token, context.acceptedAt);
  }
}
// Direct OTP and CLI callers have no retryable queue payload. Best-effort audit only; no authentication failure from logging.
export async function beginDirectEmail(kind: EmailLogKind) {
  if (mongoose.connection.readyState !== 1) return null;
  try {
    const log = await startLog({
      kind,
      source: "DIRECT",
      attempt: 1,
      maxAttempts: 1,
      finalAttempt: true,
    });
    return { id: log._id.toString(), startedAt: log.startedAt };
  } catch {
    console.error("[EMAIL AUDIT] Could not create direct attempt log");
    return null;
  }
}
export async function finishDirectEmail(
  log: { id: string; startedAt: Date } | null,
  accepted: boolean,
  errorCode?: EmailFailureCode,
) {
  if (log)
    await finishLog(
      log.id,
      log.startedAt,
      accepted ? "SMTP_ACCEPTED" : "FAILED",
      errorCode,
      accepted ? new Date() : undefined,
    );
}
