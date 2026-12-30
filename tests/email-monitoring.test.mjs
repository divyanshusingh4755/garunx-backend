import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
const requested = [],
  meta = { kind: "BOOKING_BENEFICIARY", queueJobId: "beneficiary-" + "a".repeat(64) };
const mock = {
  entry: meta,
  job: {
    data: { kind: "booking-beneficiary" },
    async getState() {
      return "failed";
    },
    async retry() {
      requested.push("retry");
    },
  },
  logFields: "",
};
const query = (rows) => ({
  select(fields) {
    mock.logFields = fields;
    return this;
  },
  sort() {
    return this;
  },
  skip() {
    return this;
  },
  limit() {
    return this;
  },
  async lean() {
    return rows;
  },
});
globalThis.monitorMock = {
  logs: {
    find() {
      return query([{ status: "SMTP_ACCEPTED" }]);
    },
    countDocuments: async () => 1,
    aggregate: async () => [{ _id: "SMTP_ACCEPTED", count: 1 }],
    findOne() {
      return query(mock.entry);
    },
  },
  notifications: {
    find() {
      return query([{ emailDelivery: { status: "FAILED" } }]);
    },
    countDocuments: async () => 1,
  },
  queue: { getJob: async () => mock.job, getJobCounts: async () => ({ failed: 1 }) },
  email: {
    verify: async () => {
      requested.push("verify");
    },
  },
};
const module = (code) => ({
  url: "data:text/javascript," + encodeURIComponent(code),
  shortCircuit: true,
});
const hook = registerHooks({
  resolve(s, c, n) {
    if (s.endsWith("email-delivery-log.model.js"))
      return module("export const EmailDeliveryLog=globalThis.monitorMock.logs");
    if (s.endsWith("notification.model.js"))
      return module("export const Notification=globalThis.monitorMock.notifications");
    if (s.endsWith("notification-email.queue.js"))
      return module("export const notificationEmailQueue=globalThis.monitorMock.queue");
    if (s.endsWith("sendEmail.js"))
      return module("export const EmailService=globalThis.monitorMock.email");
    if (s.endsWith("emailAuditPolicy.js")) return n(s.replace(/\.js$/, ".ts"), c);
    return n(s, c);
  },
});
const { getEmailLogs, getEmailFailures, getEmailHealth, verifyEmailSMTP, retryExternalEmail } =
  await import("../src/controllers/email-monitoring.controller.ts");
hook.deregister();
function response() {
  return {
    code: 200,
    status(n) {
      this.code = n;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}
test("admin listing projections omit content, addresses, raw provider identifiers", async () => {
  const req = { query: { page: "1", limit: "20" } },
    res = response();
  await getEmailLogs(req, res);
  assert.equal(res.body.data.pagination.total, 1);
  assert.doesNotMatch(mock.logFields, /queueJobId|recipient|subject|body|messageId/);
  await getEmailFailures(req, res);
  assert.doesNotMatch(mock.logFields, /recipientId|subject|body|messageId|emailDelivery.error/);
});
test("health counts and SMTP verification cached", async () => {
  const res = response();
  await getEmailHealth({}, res);
  assert.equal(res.body.data.attempts.SMTP_ACCEPTED, 1);
  assert.equal(res.body.data.queue.counts.failed, 1);
  await Promise.all([verifyEmailSMTP({}, res), verifyEmailSMTP({}, response())]);
  assert.equal(requested.filter((x) => x === "verify").length, 1);
});
test("external retry accepts only matching retained failed queue job", async () => {
  const req = { params: { id: "f".repeat(24) } },
    res = response();
  await retryExternalEmail(req, res);
  assert.equal(res.body.data.queued, true);
  mock.job.data.kind = "family-tree-invitation";
  await retryExternalEmail(req, res);
  assert.equal(res.code, 409);
  mock.entry = null;
  await retryExternalEmail(req, res);
  assert.equal(res.code, 409);
  assert.equal(requested.filter((x) => x === "retry").length, 1);
});
test("admin routes all require existing admin and notifications.send gate", () => {
  const source = readFileSync(
    new URL("../src/routes/notification.routes.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /emailMonitorAccess = \[authenticate, authorizeRoles\(Role.ADMIN\), requirePermission\("notifications.send"\)\]/,
  );
  for (const path of [
    "email-logs",
    "email-failures",
    "email-health",
    "email-health/verify",
    "email-logs/:id/retry",
  ])
    assert.ok(source.includes('"/admin/' + path + '", ...emailMonitorAccess'));
});
