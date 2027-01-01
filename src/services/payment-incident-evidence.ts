import { CashfreeService } from "./cashfree.service.js";
import { HttpError } from "../utils/httpError.js";
import { sameAmount } from "./payment-reconciliation.policy.js";

export function captureId(
  orderId: string,
  payment: { order_id: string; cf_payment_id: string | number },
): string {
  if (payment.order_id !== orderId || !payment.cf_payment_id)
    throw new HttpError(409, "Invalid provider payment identity");
  return String(payment.cf_payment_id);
}

export function terminalWithoutCapture(
  orderStatus: string,
  attempts: { payment_status: string }[],
) {
  return (
    ["EXPIRED", "TERMINATED"].includes(orderStatus) &&
    attempts.every((p) =>
      ["FAILED", "USER_DROPPED", "CANCELLED", "VOID"].includes(p.payment_status),
    )
  );
}

export async function verifyIncidentEvidence(
  incident: {
    providerOrderId: string;
    providerPaymentId: string;
    amount?: number | null;
    currency?: string | null;
  },
  action: "APPLY_PAYMENT" | "RECORD_GATEWAY_REFUND",
) {
  const order = await CashfreeService.getOrder(incident.providerOrderId);
  if (order.order_id !== incident.providerOrderId)
    throw new HttpError(409, "Provider order ID mismatch");
  const attempts = await CashfreeService.listOrderPayments(incident.providerOrderId);
  const captures = attempts.filter((p) => p.payment_status === "SUCCESS" && p.is_captured === true);
  const payment = captures.find(
    (p) => captureId(incident.providerOrderId, p) === incident.providerPaymentId,
  );
  if (
    !payment ||
    !sameAmount(Number(incident.amount), Number(payment.payment_amount)) ||
    !incident.currency ||
    payment.payment_currency !== incident.currency
  )
    throw new HttpError(409, "Capture could not be verified against Cashfree");
  const refunds = await CashfreeService.listOrderRefunds(incident.providerOrderId);
  // Unlinked refunds are ambiguous; never assume they belong to this capture.
  if (refunds.some((r) => !r.cf_payment_id || r.order_id !== incident.providerOrderId))
    throw new HttpError(409, "Ambiguous provider refund evidence");
  const terminal = (status: string) =>
    ["FAILED", "USER_DROPPED", "CANCELLED", "VOID"].includes(status);
  function refundEvidence(p: NonNullable<typeof payment>) {
    const list = refunds.filter((r) => String(r.cf_payment_id) === String(p.cf_payment_id));
    const successful = list.filter((r) => r.refund_status === "SUCCESS");
    const ids = successful.map((r) => String(r.cf_refund_id ?? ""));
    if (
      new Set(ids).size !== ids.length ||
      ids.some((id) => !id) ||
      successful.some(
        (r) =>
          r.refund_currency !== p.payment_currency ||
          !sameAmount(Number(r.refund_amount), Number(r.refund_amount)),
      )
    )
      throw new HttpError(409, "Invalid provider refund evidence");
    const refunded = successful.reduce((n, r) => n + Math.round(Number(r.refund_amount) * 100), 0);
    const pending = list.some((r) => !["SUCCESS", "CANCELLED", "FAILED"].includes(r.refund_status));
    return {
      ids,
      hasAny: list.length > 0,
      fullyRefunded: !pending && refunded === Math.round(Number(p.payment_amount) * 100),
    };
  }
  const target = refundEvidence(payment);
  const competing = attempts.filter(
    (p) => String(p.cf_payment_id) !== incident.providerPaymentId && !terminal(p.payment_status),
  );
  const othersRefunded = competing.every(
    (p) =>
      p.payment_status === "SUCCESS" && p.is_captured === true && refundEvidence(p).fullyRefunded,
  );
  if (action === "APPLY_PAYMENT" && (target.hasAny || !othersRefunded))
    throw new HttpError(409, "Competing payment or refund requires review");
  if (action === "RECORD_GATEWAY_REFUND" && !target.fullyRefunded)
    throw new HttpError(409, "Full successful gateway refund not verified");
  return { payment, order, refundIds: target.ids, onlyRefundedCapture: othersRefunded };
}
