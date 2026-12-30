import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
const customer = "111111111111111111111111",
  owner = "222222222222222222222222",
  admin = "333333333333333333333333",
  refundAdmin = "444444444444444444444444",
  viewer = "555555555555555555555555",
  req = "666666666666666666666666";
let request, users, notifications, outbox, ended, committed, staged, failEvent;
const query = (value) => ({
  select() {
    return this;
  },
  populate() {
    return this;
  },
  lean() {
    return this;
  },
  then(resolve, reject) {
    return Promise.resolve(value()).then(resolve, reject);
  },
  async *cursor() {
    yield* value();
  },
});
const matches = (u, filter) => Object.entries(filter).every(([k, v]) => u[k] === v);
globalThis.__researchMock = {
  request: () => query(() => request),
  user: (filter) => query(() => users.find((u) => matches(u, filter))),
  users: (filter) => query(() => users.filter((u) => matches(u, filter))),
  notify: async (p) => {
    notifications.push(p);
    return { created: true };
  },
  session: async () => ({
    async withTransaction(fn) {
      staged = [];
      try {
        const result = await fn();
        committed.push(...staged);
        return result;
      } finally {
        staged = [];
      }
    },
    async endSession() {
      ended++;
    },
  }),
  emit: async (p) => {
    if (failEvent) throw Error("outbox down");
    outbox.push(p);
    staged.push(p);
  },
};
const mocks = {
  mongoose:
    'export const Types={ObjectId:{isValid:x=>typeof x==="string"&&/^[0-9a-f]{24}$/.test(x)}};export default {startSession:()=>globalThis.__researchMock.session()};',
  "../types/rbac.js": 'export const Role={USER:"USER",COORDINATOR:"COORDINATOR",ADMIN:"ADMIN"};',
  "../models/family-research-request.model.js":
    "export const FamilyResearchRequest={findById:()=>globalThis.__researchMock.request()};",
  "../models/user.model.js":
    "export const User={findOne:(...a)=>globalThis.__researchMock.user(...a),exists:(...a)=>globalThis.__researchMock.user(...a),find:(...a)=>globalThis.__researchMock.users(...a)};",
  "./notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__researchMock.notify(...a)};",
  "../services/notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__researchMock.notify(...a)};",
  "./outbox.service.js":
    "export const OutboxService={createEvent:(...a)=>globalThis.__researchMock.emit(...a)};",
  "../services/booking-email.service.js": "export const BookingEmailService={};",
};
const hook = registerHooks({
  resolve(s, c, n) {
    if (s in mocks)
      return { url: "data:text/javascript," + encodeURIComponent(mocks[s]), shortCircuit: true };
    if (s.endsWith(".js") && /familyResearchEmail|family-research-email|domain-events/.test(s))
      return n(s.replace(/\.js$/, ".ts"), c);
    return n(s, c);
  },
});
const { NotificationEventHandler } = await import("../src/events/notification-event.handler.ts");
const { isResearchEmailEligible } =
  await import("../src/services/family-research-email-access.service.ts");
const { withResearchEmailEvent } =
  await import("../src/services/family-research-email-outbox.service.ts");
const {
  researchEmailCurrent,
  researchEmailVariables,
  hasActiveResearchPermission,
  RESEARCH_EMAIL_TEMPLATES,
} = await import("../src/utils/familyResearchEmail.ts");
const { renderEmail } = await import("../src/utils/emailLayout.ts");
const role = (permission) => [
  { isActive: true, key: "CUSTOM", permissions: [{ isActive: true, key: permission }] },
];
function reset() {
  request = {
    _id: req,
    customerId: customer,
    treeOwnerId: owner,
    createdBy: owner,
    status: "PENDING_PAYMENT",
    amount: 750,
    currency: "INR",
    payment: { status: "PENDING", provider: "CASHFREE" },
    description: "secret research",
    adminNotes: "secret note",
    refund: null,
  };
  users = [
    {
      _id: customer,
      role: "USER",
      email: "customer@example.test",
      isActive: true,
      isOtpVerified: true,
    },
    { _id: owner, role: "USER", email: "owner@example.test", isActive: true, isOtpVerified: true },
    ...[
      [admin, "family_research.read"],
      [refundAdmin, "family_research.refund"],
      [viewer, "other.read"],
    ].map(([id, p]) => ({
      _id: id,
      role: "ADMIN",
      email: id + "@example.test",
      isActive: true,
      isComplete: true,
      rbacRoles: role(p),
    })),
  ];
  notifications = [];
  outbox = [];
  ended = 0;
  committed = [];
  staged = [];
  failEvent = false;
}
function paid() {
  request.status = "IN_PROGRESS";
  Object.assign(request.payment, {
    status: "PAID",
    orderId: "FR_" + req,
    providerPaymentId: "secret-gateway-id",
    paidAt: new Date(),
    paymentSessionId: "secret-session",
  });
}
function pendingRefund() {
  paid();
  request.status = "CANCELLED";
  request.cancelledAt = new Date();
  request.payment.status = "REFUND_PENDING";
  request.refund = { amount: 750, status: "PENDING", reason: "secret reason" };
}
const makeEvent = (name) => ({
  eventType: "FAMILY_RESEARCH." + name,
  eventId: "FAMILY_RESEARCH." + name + ":" + req,
  aggregateId: req,
  payload: { requestId: req, amount: 999, description: "untrusted data" },
});
const run = (name) => NotificationEventHandler.handle(makeEvent(name));
test("new request goes to paying customer (not tree owner/coordinator), email only, no private data", async () => {
  reset();
  await run("CREATED");
  assert.equal(notifications.length, 1);
  const n = notifications[0];
  assert.equal(n.recipientId, customer);
  assert.equal(n.templateCode, "FAMILY_RESEARCH_REQUEST_CREATED");
  assert.deepEqual(n.channels, { email: true, inApp: false, push: false });
  assert.deepEqual(n.variables, { amount: "INR 750.00" });
  assert.doesNotMatch(JSON.stringify(n), /secret|untrusted|999/);
  paid();
  assert.equal(
    await isResearchEmailEligible(n.templateCode, req, customer, "USER", users[0].email),
    false,
  );
});
test("paid receipt uses DB-confirmed amount and only read-authorized active administrator", async () => {
  reset();
  paid();
  await run("PAYMENT_CONFIRMED");
  assert.deepEqual(
    notifications.map((n) => [n.templateCode, n.recipientId]),
    [
      ["FAMILY_RESEARCH_PAYMENT_CONFIRMED", customer],
      ["FAMILY_RESEARCH_PAID_ADMIN", admin],
    ],
  );
  assert.deepEqual(notifications[0].variables, { amount: "INR 750.00" });
  assert.deepEqual(notifications[1].variables, {});
  assert.doesNotMatch(JSON.stringify(notifications), /secret|untrusted|999/);
  const n = notifications[1];
  assert.equal(
    await isResearchEmailEligible(n.templateCode, req, admin, "ADMIN", users[2].email),
    true,
  );
  users[2].rbacRoles = role("other.read");
  assert.equal(
    await isResearchEmailEligible(n.templateCode, req, admin, "ADMIN", users[2].email),
    false,
  );
});
test("payment verification requires persisted Cashfree reference, payment id and time", async () => {
  reset();
  paid();
  request.payment.orderId = "wrong";
  await run("PAYMENT_CONFIRMED");
  assert.equal(notifications.length, 0);
  request.payment.orderId = "FR_" + req;
  request.payment.providerPaymentId = null;
  await run("PAYMENT_CONFIRMED");
  assert.equal(notifications.length, 0);
});
test("completion only with persisted result and payment; receipt remains valid but admin work alert stale", async () => {
  reset();
  paid();
  request.status = "COMPLETED";
  request.completedAt = new Date();
  await run("COMPLETED");
  assert.equal(notifications.length, 0);
  request.resultMemberId = "private-member";
  await run("COMPLETED");
  assert.equal(notifications[0].templateCode, "FAMILY_RESEARCH_COMPLETED");
  assert.doesNotMatch(JSON.stringify(notifications), /private-member/);
  assert.equal(researchEmailCurrent("FAMILY_RESEARCH_PAYMENT_CONFIRMED", request, req), true);
  assert.equal(researchEmailCurrent("FAMILY_RESEARCH_PAID_ADMIN", request, req), false);
});
test("unpaid cancellation and late payment: stale cancellation invalid; refund pending dedupes across paths", async () => {
  reset();
  request.status = "CANCELLED";
  request.cancelledAt = new Date();
  await run("CANCELLED");
  assert.equal(notifications[0].templateCode, "FAMILY_RESEARCH_CANCELLED");
  pendingRefund();
  assert.equal(researchEmailCurrent("FAMILY_RESEARCH_CANCELLED", request, req), false);
  notifications = [];
  await run("CANCELLED");
  await run("REFUND_PENDING");
  assert.deepEqual(
    notifications.map((n) => n.recipientId),
    [customer, refundAdmin, customer, refundAdmin],
  );
  assert.equal(notifications[0].dedupeKey, notifications[2].dedupeKey);
  assert.equal(notifications[1].dedupeKey, notifications[3].dedupeKey);
  assert.deepEqual(notifications[0].variables, { amount: "INR 750.00" });
  assert.deepEqual(notifications[1].variables, {});
});
test("no duplicate refund success, no stale pending message after wallet credit", async () => {
  reset();
  pendingRefund();
  request.payment.status = "REFUNDED";
  request.refund.status = "SUCCESS";
  request.refund.walletTransactionId = "ledger";
  await run("REFUND_PENDING");
  await run("CANCELLED");
  assert.equal(notifications.length, 0);
  assert.equal(
    await isResearchEmailEligible(
      "FAMILY_RESEARCH_REFUND_PENDING",
      req,
      customer,
      "USER",
      users[0].email,
    ),
    false,
  );
});
test("delivery eligibility rejects switched role/email, deactivated customer, wrong customer and unauthorized admin", async () => {
  reset();
  paid();
  const code = "FAMILY_RESEARCH_PAYMENT_CONFIRMED";
  assert.equal(await isResearchEmailEligible(code, req, customer, "USER", users[0].email), true);
  assert.equal(await isResearchEmailEligible(code, req, owner, "USER", users[1].email), false);
  assert.equal(await isResearchEmailEligible(code, req, customer, "ADMIN", users[0].email), false);
  assert.equal(
    await isResearchEmailEligible(code, req, customer, "USER", "old@example.test"),
    false,
  );
  users[0].isActive = false;
  assert.equal(await isResearchEmailEligible(code, req, customer, "USER", users[0].email), false);
  assert.equal(
    hasActiveResearchPermission(
      [{ isActive: true, isSystem: true, key: "SUPER_ADMIN" }],
      "family_research.refund",
    ),
    true,
  );
  assert.equal(
    hasActiveResearchPermission(
      [{ isActive: false, isSystem: true, key: "SUPER_ADMIN" }],
      "family_research.refund",
    ),
    false,
  );
});
test("malformed event refs rejected; ineligible/missing state skipped", async () => {
  reset();
  const bad = makeEvent("CREATED");
  bad.payload.requestId = owner;
  await assert.rejects(() => NotificationEventHandler.handle(bad), /Invalid/);
  request = null;
  await run("CREATED");
  assert.equal(notifications.length, 0);
});
test("transactional producer emits only when state changes and uses same session; outbox failure aborts", async () => {
  reset();
  let session;
  const result = await withResearchEmailEvent(
    "FAMILY_RESEARCH.CREATED",
    async (s) => {
      session = s;
      staged.push("mutation");
      return { id: req };
    },
    (r) => r.id,
  );
  assert.equal(result.id, req);
  assert.equal(outbox[0].session, session);
  assert.deepEqual(outbox[0].payload, { requestId: req });
  assert.equal(committed.length, 2);
  await withResearchEmailEvent(
    "FAMILY_RESEARCH.CREATED",
    async () => null,
    () => null,
  );
  assert.equal(outbox.length, 1);
  failEvent = true;
  await assert.rejects(
    () =>
      withResearchEmailEvent(
        "FAMILY_RESEARCH.CREATED",
        async () => {
          staged.push("uncommitted mutation");
          return req;
        },
        (x) => x,
      ),
    /outbox down/,
  );
  assert.equal(committed.length, 2);
  assert.equal(ended, 3);
});
test("seven seed templates use safe fields and branded plaintext/HTML; existing refund email retained", () => {
  reset();
  for (const [code, t] of Object.entries(RESEARCH_EMAIL_TEMPLATES)) {
    const variables = researchEmailVariables(code, request);
    const body = t.body.replace("{{amount}}", variables.amount ?? "");
    const rendered = renderEmail({ title: t.title, paragraphs: [body] });
    assert.ok(rendered.html.includes(t.title));
    assert.ok(rendered.text.includes(body));
  }
  const seed = readFileSync(
    new URL("../src/scripts/seed-family-research-email-phase6.js", import.meta.url),
    "utf8",
  );
  for (const code of Object.keys(RESEARCH_EMAIL_TEMPLATES)) assert.ok(seed.includes(code));
  assert.doesNotMatch(seed, /WALLET_FAMILY_RESEARCH_REFUND/);
});
test("all research write paths use transaction wrapper, while existing wallet refund and post-commit bell remain", () => {
  for (const [file, codes] of Object.entries({
    request: ["CREATED"],
    payment: ["PAYMENT_CONFIRMED", "REFUND_PENDING"],
    completion: ["COMPLETED"],
    refund: ["CANCELLED"],
  })) {
    const source = readFileSync(
      new URL(`../src/services/family-research-${file}.service.ts`, import.meta.url),
      "utf8",
    );
    for (const code of codes)
      assert.ok(source.includes("withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_" + code));
    if (file !== "request")
      assert.match(source, /FamilyResearchNotificationService.syncNotifications/);
  }
  const refund = readFileSync(
    new URL("../src/services/family-research-refund.service.ts", import.meta.url),
    "utf8",
  );
  assert.match(refund, /WalletService.creditFamilyResearchRefund/);
  assert.doesNotMatch(refund, /FAMILY_RESEARCH_REFUND_SUCCESS/);
  reset();
  pendingRefund();
  request.refund.amount = 1;
  assert.equal(researchEmailCurrent("FAMILY_RESEARCH_REFUND_PENDING", request, req), false);
});
test.after(() => hook.deregister());
