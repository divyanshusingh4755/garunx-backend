import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { safeFailureCode, retentionDays, safeQueueJobId } from "../src/utils/emailAuditPolicy.ts";

const logs = [],
  states = new Map();
const stateModel = {
  async findOneAndUpdate(filter, update) {
    const old = states.get(filter._id);
    if (old && (old.acceptedAt || old.leaseUntil > filter.leaseUntil.$lte))
      throw Object.assign(new Error("duplicate"), { code: 11000 });
    const state = { ...old, ...update.$set };
    states.set(filter._id, state);
    return state;
  },
  findById(key) {
    return {
      select() {
        return {
          async lean() {
            return states.get(key);
          },
        };
      },
    };
  },
  async updateOne(filter, update) {
    const state = states.get(filter._id);
    if (!state || state.leaseToken !== filter.leaseToken) return { matchedCount: 0 };
    Object.assign(state, update.$set);
    if (update.$unset) delete state.leaseToken;
    return { matchedCount: 1 };
  },
};
const logModel = {
  async create(meta) {
    const row = { ...meta, _id: String(logs.length) };
    logs.push(row);
    return row;
  },
  async updateOne(filter, update) {
    Object.assign(logs[Number(filter._id)], update.$set);
  },
};
globalThis.phase9Mocks = { stateModel, logModel };
const mock = (source) => ({
  url: "data:text/javascript," + encodeURIComponent(source),
  shortCircuit: true,
});
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "mongoose") return mock("export default {connection:{readyState:1}}");
    if (specifier.endsWith("/email-delivery-log.model.js"))
      return mock("export const EmailDeliveryLog=globalThis.phase9Mocks.logModel");
    if (specifier.endsWith("/email-delivery-state.model.js"))
      return mock("export const EmailDeliveryState=globalThis.phase9Mocks.stateModel");
    if (specifier.endsWith("emailAuditContext.js") || specifier.endsWith("emailAuditPolicy.js"))
      return next(specifier.replace(/\.js$/, ".ts"), context);
    return next(specifier, context);
  },
});
const { runQueuedEmail, beginDirectEmail, finishDirectEmail, EmailDeliveryBusyError } =
  await import("../src/services/email-delivery-audit.service.ts");
const { emailAuditContext } = await import("../src/utils/emailAuditContext.ts");
hook.deregister();
const id = "1".repeat(24),
  meta = {
    kind: "NOTIFICATION",
    notificationId: id,
    jobId: "email-" + id,
    attempt: 1,
    maxAttempts: 4,
  };
const noReconcile = async () => {};

test("safe error classification, bounded retention, sanitized queue IDs", () => {
  assert.equal(safeFailureCode({ code: "EAUTH", message: "secret@example.com" }), "SMTP_AUTH");
  assert.equal(safeFailureCode({ responseCode: 421 }), "SMTP_TEMPORARY");
  assert.equal(safeFailureCode({ responseCode: 550 }), "SMTP_REJECTED");
  assert.equal(safeFailureCode({ code: "ETIMEDOUT" }), "SMTP_NETWORK");
  assert.equal(retentionDays("3"), 30);
  assert.equal(retentionDays("90"), 90);
  assert.equal(safeQueueJobId("secret@example.com"), undefined);
  assert.equal(safeQueueJobId(meta.jobId), meta.jobId);
});
test("SMTP acceptance survives downstream failure and manual job ID retry", async () => {
  let sent = 0,
    reconciled = 0;
  await runQueuedEmail(
    meta,
    async () => {
      sent++;
      const context = emailAuditContext.getStore();
      context.acceptedAt = new Date();
      await context.onAccepted(context.acceptedAt);
      throw new Error("database update failed");
    },
    async () => {
      reconciled++;
    },
  );
  const second = await runQueuedEmail(
    { ...meta, jobId: "email-retry-" + id + "-123", attempt: 2 },
    async () => {
      sent++;
    },
    async () => {
      reconciled++;
    },
  );
  assert.equal(sent, 1);
  assert.equal(reconciled, 2);
  assert.equal(second.reason, "ALREADY_ACCEPTED");
  assert.equal(logs.at(-2).status, "SMTP_ACCEPTED");
  assert.equal(logs.at(-1).status, "SKIPPED");
});
test("concurrent jobs for same notification do not both send", async () => {
  const n = "2".repeat(24),
    m = { ...meta, notificationId: n, jobId: "email-" + n };
  let release, entered;
  const ready = new Promise((r) => (entered = r)),
    barrier = new Promise((r) => (release = r));
  const first = runQueuedEmail(
    m,
    async () => {
      entered();
      await barrier;
      return { skipped: true };
    },
    noReconcile,
  );
  await ready;
  await assert.rejects(
    runQueuedEmail(m, async () => assert.fail("duplicate send"), noReconcile),
    EmailDeliveryBusyError,
  );
  release();
  await first;
});
test("real failures logged without provider text and may retry", async () => {
  const n = "3".repeat(24),
    m = { ...meta, notificationId: n, jobId: "email-" + n };
  await assert.rejects(
    runQueuedEmail(
      m,
      async () => {
        emailAuditContext.getStore().failureCode = "SMTP_AUTH";
        throw new Error("secret@example.com 123456");
      },
      noReconcile,
    ),
  );
  assert.equal(logs.at(-1).status, "FAILED");
  assert.equal(logs.at(-1).errorCode, "SMTP_AUTH");
  await runQueuedEmail({ ...m, attempt: 2 }, async () => ({ skipped: true }), noReconcile);
  assert.equal(logs.at(-1).status, "SKIPPED");
  assert.doesNotMatch(JSON.stringify(logs), /secret@example.com|123456/);
});
test("direct OTP logs are metadata only and non-retryable", async () => {
  const log = await beginDirectEmail("OTP_RESET");
  await finishDirectEmail(log, true);
  const row = logs.at(-1);
  assert.equal(row.source, "DIRECT");
  assert.equal(row.kind, "OTP_RESET");
  assert.equal(row.status, "SMTP_ACCEPTED");
  assert.equal(row.queueJobId, undefined);
  assert.equal(row.notificationId, undefined);
});
