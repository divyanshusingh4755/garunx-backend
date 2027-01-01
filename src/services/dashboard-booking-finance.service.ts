import { Booking } from "../models/booking.model.js";

// All checkout/payments currently use INR. Do not silently combine other currencies,
// substitute the quoted grand total for actual captures, or guess missing captures.
export interface BookingFinancials {
  currency: "INR";
  grossCapturedAmount: number | null;
  successfulRefundAmount: number | null;
  netRevenueAfterRefunds: number | null;
  capturedBookingCount: number;
  invalidPaymentCount: number;
  status: "complete" | "incomplete";
}

interface FinanceRow { count: number; invalid: number; paid: number; refunded: number }
export function summarizeBookingFinancials(row?: FinanceRow): BookingFinancials {
  const { count = 0, invalid = 0, paid = 0, refunded = 0 } = row ?? {};
  const complete = invalid === 0 && [paid, refunded].every(Number.isSafeInteger) && paid >= refunded && refunded >= 0;
  return {
    currency: "INR",
    grossCapturedAmount: complete ? paid / 100 : null,
    successfulRefundAmount: complete ? refunded / 100 : null,
    netRevenueAfterRefunds: complete ? (paid - refunded) / 100 : null,
    capturedBookingCount: count,
    invalidPaymentCount: invalid,
    status: complete ? "complete" : "incomplete",
  };
}
const paymentStatuses = ["PAID", "PARTIAL_REFUND", "REFUNDED"];
const safeAmount = (path: string) => ({
  $cond: [{ $isNumber: path }, { $and: [
    { $gte: [path, 0] },
    { $lte: [path, Number.MAX_SAFE_INTEGER / 100] },
    { $lte: [{ $abs: { $subtract: [{ $multiply: [path, 100] }, { $round: [{ $multiply: [path, 100] }, 0] }] } }, 0.000001] },
  ] }, false],
});

export async function getBookingFinancials(period?: { from: Date; to: Date }): Promise<BookingFinancials> {
  const [row] = await Booking.aggregate<FinanceRow>([
    { $match: { isDeleted: false, ...(period ? { createdAt: { $gte: period.from, $lte: period.to } } : {}),
      $or: [{ "payment.status": { $in: paymentStatuses } }, { "payment.amountPaid": { $gt: 0 } }, { "payment.refundAmount": { $gt: 0 } }],
    } },
    { $project: {
      status: "$payment.status", currency: "$payment.currency",
      paid: "$payment.amountPaid",
      // Legacy PAID records may omit the default zero refund amount.
      refunded: { $cond: [{ $eq: ["$payment.status", "PAID"] }, { $ifNull: ["$payment.refundAmount", 0] }, "$payment.refundAmount"] },
    } },
    { $set: { validAmounts: { $and: [safeAmount("$paid"), safeAmount("$refunded")] } } },
    { $set: {
      paidPaise: { $cond: ["$validAmounts", { $round: [{ $multiply: ["$paid", 100] }, 0] }, 0] },
      refundedPaise: { $cond: ["$validAmounts", { $round: [{ $multiply: ["$refunded", 100] }, 0] }, 0] },
    } },
    { $set: { valid: { $and: [
      "$validAmounts", { $eq: ["$currency", "INR"] }, { $gt: ["$paidPaise", 0] },
      { $switch: { branches: [
        { case: { $eq: ["$status", "PAID"] }, then: { $eq: ["$refundedPaise", 0] } },
        { case: { $eq: ["$status", "PARTIAL_REFUND"] }, then: { $and: [
          { $gt: ["$refundedPaise", 0] }, { $lt: ["$refundedPaise", "$paidPaise"] },
        ] } },
        { case: { $eq: ["$status", "REFUNDED"] }, then: { $eq: ["$refundedPaise", "$paidPaise"] } },
      ], default: false } },
    ] } } },
    { $group: {
      _id: null, count: { $sum: 1 },
      invalid: { $sum: { $cond: ["$valid", 0, 1] } },
      paid: { $sum: { $cond: ["$valid", "$paidPaise", 0] } },
      refunded: { $sum: { $cond: ["$valid", "$refundedPaise", 0] } },
    } },
  ]).option({ maxTimeMS: 15000 });
  return summarizeBookingFinancials(row);
}
