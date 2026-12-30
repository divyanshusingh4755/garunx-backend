import { test } from "node:test";
import assert from "node:assert/strict";
import {
  receiptParagraphs,
  isCurrentReminder,
  beneficiaryContent,
  isCurrentBeneficiaryEvent,
  BOOKING_EMAIL_CODES,
} from "../src/utils/bookingEmail.ts";
import { renderEmail } from "../src/utils/emailLayout.ts";
const paid = {
  status: "PAID",
  amountPaid: 1250,
  paidAt: new Date("2026-12-17T05:00:00Z"),
  currency: "INR",
};
test("only settled payments with valid amount and date get a receipt", () => {
  assert.match(receiptParagraphs("GX-42", paid).join(" "), /1,250/);
  for (const status of ["FAILED", "PENDING", "PROCESSING"])
    assert.deepEqual(receiptParagraphs("GX-42", { ...paid, status }), []);
  assert.deepEqual(receiptParagraphs("GX-42", { ...paid, amountPaid: NaN }), []);
  assert.deepEqual(receiptParagraphs("GX-42", { ...paid, paidAt: undefined }), []);
  assert.match(
    receiptParagraphs("GX-42", { ...paid, status: "PARTIAL_REFUND" }).join(" "),
    /original payment/,
  );
  assert.match(
    receiptParagraphs("GX-42", { ...paid, status: "REFUNDED" }).join(" "),
    /not the outstanding balance/,
  );
});
test("receipt never exposes gateway session, buyer details, or internal commission", () => {
  const text = receiptParagraphs("GX-42", {
    ...paid,
    paymentSessionId: "secret-session",
    commissionAmount: 520,
    customerDetails: { email: "secret@example.com" },
  }).join(" ");
  assert.doesNotMatch(text, /secret|520/);
  assert.match(text, /not a tax invoice/);
});
test("payment and booking reminders stop after status or schedule changes", () => {
  const now = 1000,
    due = new Date(2000);
  assert.equal(
    isCurrentReminder("PAYMENT_EXPIRY_REMINDER", "PENDING_PAYMENT", "PENDING", due, 2000, now),
    true,
  );
  assert.equal(
    isCurrentReminder("PAYMENT_EXPIRY_REMINDER", "CONFIRMED", "PAID", due, 2000, now),
    false,
  );
  assert.equal(
    isCurrentReminder("BOOKING_24_HOUR_REMINDER", "ASSIGNED", "PAID", due, 2000, now),
    true,
  );
  assert.equal(
    isCurrentReminder("BOOKING_24_HOUR_REMINDER", "CANCELLED", "PAID", due, 2000, now),
    false,
  );
  assert.equal(
    isCurrentReminder("COORDINATOR_BOOKING_24_HOUR_REMINDER", "ASSIGNED", "PAID", due, 3000, now),
    false,
  );
  assert.equal(
    isCurrentReminder("BOOKING_24_HOUR_REMINDER", "ASSIGNED", "PAID", due, 2000, 2000),
    false,
  );
});
test("beneficiary event must match current booking state and schedule", () => {
  const now = 1000,
    due = new Date(2000);
  assert.equal(isCurrentBeneficiaryEvent("rescheduled", "ASSIGNED", due, 2000, now), true);
  assert.equal(isCurrentBeneficiaryEvent("rescheduled", "ASSIGNED", due, 3000, now), false);
  assert.equal(isCurrentBeneficiaryEvent("confirmed", "CANCELLED", due, 2000, now), false);
  assert.equal(isCurrentBeneficiaryEvent("cancelled", "CANCELLED", due, undefined, now), true);
  assert.equal(isCurrentBeneficiaryEvent("completed", "ASSIGNED", due, undefined, now), false);
});
test("beneficiary content contains minimal details and branded layout escapes input", () => {
  const content = beneficiaryContent("confirmed", "<img src=x>", new Date(2000));
  const { html, text } = renderEmail(content);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img src=x>/);
  assert.match(text, /IST/);
  assert.doesNotMatch(text, /payment|invoice|OTP|token/i);
  assert.ok(BOOKING_EMAIL_CODES.has("PAYMENT_REFUNDED"));
  assert.ok(!BOOKING_EMAIL_CODES.has("REVIEW_RECEIVED"));
});
