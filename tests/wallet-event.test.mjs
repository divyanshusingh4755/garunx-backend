// Test real financial handlers and eligibility service without MongoDB, Redis or SMTP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
const owner = "111111111111111111111111",
  wallet = "222222222222222222222222",
  tx = "333333333333333333333333",
  req = "444444444444444444444444",
  admin = "555555555555555555555555",
  viewer = "666666666666666666666666";
const calls = [];
let ledger, withdrawal, roleMap, admins;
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
  then(resolve) {
    return Promise.resolve(value()).then(resolve);
  },
  async *cursor() {
    yield* value();
  },
});
globalThis.__walletMock = {
  ledger: () => query(() => ledger),
  withdrawal: () => query(() => withdrawal),
  admins: () => query(() => admins),
  admin: (filter) => query(() => roleMap[filter._id]),
  notify: async (p) => {
    calls.push(p);
    return { created: true };
  },
};
const mocked = {
  mongoose:
    'export const Types={ObjectId:{isValid:x=>typeof x==="string"&&/^[0-9a-f]{24}$/.test(x)}};',
  "../models/user.model.js":
    "export const User={find:(...a)=>globalThis.__walletMock.admins(...a),findOne:(...a)=>globalThis.__walletMock.admin(...a)};",
  "../models/wallet-transaction.model.js":
    "export const WalletTransaction={findById:(...a)=>globalThis.__walletMock.ledger(...a)};",
  "../models/withdrawal-request.model.js":
    "export const WithdrawalRequest={findById:(...a)=>globalThis.__walletMock.withdrawal(...a)};",
  "../types/rbac.js": 'export const Role={USER:"USER",COORDINATOR:"COORDINATOR",ADMIN:"ADMIN"};',
  "./notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__walletMock.notify(...a)};",
  "../services/notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__walletMock.notify(...a)};",
  "../services/booking-email.service.js": "export const BookingEmailService={};",
};
const hook = registerHooks({
  resolve(s, c, n) {
    if (s in mocked)
      return { url: "data:text/javascript," + encodeURIComponent(mocked[s]), shortCircuit: true };
    if (
      s.endsWith(".js") &&
      [
        "./domain-events.js",
        "../services/wallet-notification.service.js",
        "./wallet-notification-access.service.js",
        "../utils/walletNotificationPolicy.js",
      ].includes(s)
    )
      return n(s.replace(/\.js$/, ".ts"), c);
    return n(s, c);
  },
});
const { WalletNotificationService } =
  await import("../src/services/wallet-notification.service.ts");
const { isFinancialEmailEligible } =
  await import("../src/services/wallet-notification-access.service.ts");
const { NotificationEventHandler } = await import("../src/events/notification-event.handler.ts");
function reset() {
  calls.length = 0;
  ledger = {
    walletId: wallet,
    ownerId: owner,
    ownerRole: "COORDINATOR",
    type: "COORDINATOR_EARNING",
    direction: "CREDIT",
    amount: 500,
    description: "private note",
    idempotencyKey: "secret",
  };
  withdrawal = {
    ownerId: owner,
    ownerRole: "COORDINATOR",
    amount: 500,
    status: "PENDING",
    destinationSnapshot: { accountNumber: "secret-bank" },
    adminNotes: "secret-note",
    paymentReference: "secret-reference",
  };
  admins = [
    { _id: admin, email: "admin@example.test" },
    { _id: viewer, email: "viewer@example.test" },
  ];
  roleMap = {
    [admin]: {
      rbacRoles: [
        { isActive: true, permissions: [{ isActive: true, key: "wallet.withdrawal.approve" }] },
      ],
    },
    [viewer]: {
      rbacRoles: [
        { isActive: true, permissions: [{ isActive: true, key: "wallet.withdrawal.read" }] },
      ],
    },
  };
}
const walletEvent = (type = "WALLET.CREDITED") => ({
  eventId: type + ":" + tx,
  eventType: type,
  aggregateId: wallet,
  payload: {
    transactionId: tx,
    walletId: wallet,
    ownerId: owner,
    ownerRole: ledger.ownerRole,
    amount: 500,
    transactionType: ledger.type,
  },
});
const withdrawalEvent = (type = "WITHDRAWAL.REQUESTED") => ({
  eventId: type + ":" + req,
  eventType: type,
  aggregateId: req,
  payload: {
    withdrawalRequestId: req,
    ownerId: owner,
    ownerRole: "COORDINATOR",
    amount: 500,
    adminNotes: "secret-payload",
    paymentReference: "secret-reference",
  },
});
test("real outbox routes wallet earning to owner with deterministic key and no private fields", async () => {
  reset();
  await NotificationEventHandler.handle(walletEvent());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].templateCode, "WALLET_COORDINATOR_EARNING");
  assert.equal(calls[0].recipientId, owner);
  assert.match(calls[0].dedupeKey, new RegExp(tx));
  assert.doesNotMatch(JSON.stringify(calls), /secret|private note/);
});
test("duplicate refund and withdrawal debit skipped; family research gets email only", async () => {
  reset();
  ledger.type = "BOOKING_REFUND";
  await WalletNotificationService.handleWallet(walletEvent());
  assert.equal(calls.length, 0);
  ledger.type = "WITHDRAWAL";
  ledger.direction = "DEBIT";
  await WalletNotificationService.handleWallet(walletEvent("WALLET.DEBITED"));
  assert.equal(calls.length, 0);
  ledger.type = "FAMILY_RESEARCH_REFUND";
  ledger.direction = "CREDIT";
  ledger.ownerRole = "USER";
  await WalletNotificationService.handleWallet(walletEvent());
  assert.deepEqual(calls[0].channels, { email: true, push: false, inApp: false });
});
test("admin adjustment debit and mismatch validation", async () => {
  reset();
  ledger.type = "ADMIN_DEBIT";
  ledger.direction = "DEBIT";
  await WalletNotificationService.handleWallet(walletEvent("WALLET.DEBITED"));
  assert.equal(calls[0].templateCode, "WALLET_ADMIN_DEBIT");
  const bad = walletEvent("WALLET.DEBITED");
  bad.payload.amount = 999;
  await assert.rejects(WalletNotificationService.handleWallet(bad), /match/);
  bad.payload.amount = 500;
  bad.payload.ownerId = viewer;
  await assert.rejects(WalletNotificationService.handleWallet(bad), /match/);
  assert.equal(calls.length, 1);
});
test("request notifies owner and approver only, no sensitive data", async () => {
  reset();
  await NotificationEventHandler.handle(withdrawalEvent());
  assert.deepEqual(
    calls.map((c) => c.recipientId),
    [owner, admin],
  );
  assert.equal(calls[1].templateCode, "WITHDRAWAL_PENDING_ADMIN");
  assert.doesNotMatch(JSON.stringify(calls), /secret|accountNumber/);
  assert.equal(
    await isFinancialEmailEligible("WITHDRAWAL_PENDING_ADMIN", req, admin, "ADMIN"),
    true,
  );
  roleMap[admin] = { rbacRoles: [] };
  assert.equal(
    await isFinancialEmailEligible("WITHDRAWAL_PENDING_ADMIN", req, admin, "ADMIN"),
    false,
  );
});
test("each withdrawal transition routed, stale states skipped and paid checked again", async () => {
  reset();
  for (const status of ["APPROVED", "PROCESSING", "PAID", "REJECTED", "CANCELLED"]) {
    calls.length = 0;
    withdrawal.status = status;
    await NotificationEventHandler.handle(withdrawalEvent("WITHDRAWAL." + status));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].templateCode, "WITHDRAWAL_" + status);
  }
  calls.length = 0;
  withdrawal.status = "PAID";
  await WalletNotificationService.handleWithdrawal(withdrawalEvent("WITHDRAWAL.APPROVED"));
  assert.equal(calls.length, 0);
  assert.equal(await isFinancialEmailEligible("WITHDRAWAL_PAID", req, owner, "COORDINATOR"), true);
  assert.equal(
    await isFinancialEmailEligible("WITHDRAWAL_PAID", req, viewer, "COORDINATOR"),
    false,
  );
  assert.equal(
    await isFinancialEmailEligible("WITHDRAWAL_APPROVED", req, owner, "COORDINATOR"),
    false,
  );
  assert.equal(
    await isFinancialEmailEligible("WALLET_COORDINATOR_EARNING", tx, owner, "COORDINATOR"),
    true,
  );
  assert.equal(
    await isFinancialEmailEligible("WALLET_ADMIN_CREDIT", tx, owner, "COORDINATOR"),
    false,
  );
});
