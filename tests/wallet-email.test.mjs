import { test } from "node:test";
import assert from "node:assert/strict";
import {
  walletTemplate,
  withdrawalState,
  formatWalletAmount,
  hasWithdrawalApproval,
  FINANCIAL_EMAIL_CODES,
} from "../src/utils/walletNotificationPolicy.ts";
import { renderEmail } from "../src/utils/emailLayout.ts";

test("wallet types map to correct messages and related event duplicates are suppressed", () => {
  assert.equal(walletTemplate("COORDINATOR_EARNING", "CREDIT"), "WALLET_COORDINATOR_EARNING");
  assert.equal(walletTemplate("ADMIN_DEBIT", "DEBIT"), "WALLET_ADMIN_DEBIT");
  assert.equal(walletTemplate("ADMIN_CREDIT", "CREDIT"), "WALLET_ADMIN_CREDIT");
  assert.equal(walletTemplate("FAMILY_RESEARCH_REFUND", "CREDIT"), "WALLET_FAMILY_RESEARCH_REFUND");
  assert.equal(walletTemplate("BOOKING_REFUND", "CREDIT"), null);
  assert.equal(walletTemplate("WITHDRAWAL", "DEBIT"), null);
  assert.throws(() => walletTemplate("ADMIN_CREDIT", "DEBIT"));
  assert.throws(() => walletTemplate("toString", "CREDIT"));
});
test("withdrawal requested, approved, processing, paid, rejected and cancelled are distinct states", () => {
  for (const [code, status] of Object.entries({
    WITHDRAWAL_REQUESTED: "PENDING",
    WITHDRAWAL_APPROVED: "APPROVED",
    WITHDRAWAL_PROCESSING: "PROCESSING",
    WITHDRAWAL_PAID: "PAID",
    WITHDRAWAL_REJECTED: "REJECTED",
    WITHDRAWAL_CANCELLED: "CANCELLED",
    WITHDRAWAL_PENDING_ADMIN: "PENDING",
  })) {
    assert.equal(withdrawalState(code), status);
    assert.ok(FINANCIAL_EMAIL_CODES.has(code));
  }
  assert.equal(withdrawalState("toString"), undefined);
});
test("valid INR amount formatting and invalid amounts fail closed", () => {
  assert.match(formatWalletAmount(1250.5), /1,250.50/);
  for (const amount of [NaN, Infinity, -1, 0]) assert.throws(() => formatWalletAmount(amount));
});
test("only active authorized approvers or system super-admins qualify", () => {
  assert.equal(
    hasWithdrawalApproval([
      { isActive: true, permissions: [{ isActive: true, key: "wallet.withdrawal.approve" }] },
    ]),
    true,
  );
  assert.equal(
    hasWithdrawalApproval([{ isActive: true, isSystem: true, key: "SUPER_ADMIN" }]),
    true,
  );
  assert.equal(
    hasWithdrawalApproval([{ isActive: true, isSystem: false, key: "SUPER_ADMIN" }]),
    false,
  );
  assert.equal(
    hasWithdrawalApproval([
      { isActive: false, permissions: [{ isActive: true, key: "wallet.withdrawal.approve" }] },
    ]),
    false,
  );
  assert.equal(
    hasWithdrawalApproval([
      { isActive: true, permissions: [{ isActive: false, key: "wallet.withdrawal.approve" }] },
    ]),
    false,
  );
  assert.equal(
    hasWithdrawalApproval([
      { isActive: true, permissions: [{ isActive: true, key: "wallet.withdrawal.read" }] },
    ]),
    false,
  );
  assert.equal(hasWithdrawalApproval(null), false);
});
test("financial branded emails escape markup and provide plaintext", () => {
  const result = renderEmail({
    title: "Withdrawal <b>paid</b>",
    paragraphs: ["Amount: " + formatWalletAmount(500)],
  });
  assert.match(result.html, /&lt;b&gt;paid&lt;\/b&gt;/);
  assert.match(result.text, /500/);
});
