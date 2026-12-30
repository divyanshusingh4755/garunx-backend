export type ResearchEmailState = {
  status: string;
  amount: number;
  currency: string;
  payment: {
    status: string;
    provider?: string | null;
    orderId?: string | null;
    providerPaymentId?: string | null;
    paidAt?: Date | null;
  };
  completedAt?: Date | null;
  resultMemberId?: unknown;
  cancelledAt?: Date | null;
  refund?: {
    status: string;
    amount: number;
    walletTransactionId?: unknown;
    refundedAt?: Date | null;
  } | null;
};

export const RESEARCH_EMAIL_TEMPLATES = {
  FAMILY_RESEARCH_REQUEST_CREATED: {
    title: "Family research request received",
    body: "Your family member research request has been created. The fee is {{amount}}. Research begins after payment is verified. Open GarunX to review the request and pay securely.",
    target: "customer",
    category: "SYSTEM",
  },
  FAMILY_RESEARCH_PAYMENT_CONFIRMED: {
    title: "Family research payment confirmed",
    body: "Your payment of {{amount}} has been verified. Your research request has passed payment verification. Open GarunX to view the latest status.",
    target: "customer",
    category: "PAYMENT",
  },
  FAMILY_RESEARCH_PAID_ADMIN: {
    title: "Paid family research request",
    body: "A paid family research request is awaiting processing. Open the authorized GarunX dashboard to review it.",
    target: "admin",
    permission: "family_research.read",
    category: "PAYMENT",
  },
  FAMILY_RESEARCH_COMPLETED: {
    title: "Family research completed",
    body: "Your family member research has been completed. Sign in to GarunX to review the result securely.",
    target: "customer",
    category: "SYSTEM",
  },
  FAMILY_RESEARCH_CANCELLED: {
    title: "Family research cancelled",
    body: "Your unpaid family research request has been cancelled. Open GarunX to review its latest status.",
    target: "customer",
    category: "SYSTEM",
  },
  FAMILY_RESEARCH_REFUND_PENDING: {
    title: "Family research refund pending",
    body: "Your family research request was cancelled and your verified payment of {{amount}} is awaiting refund processing. Once processed, the refund will be credited to your GarunX wallet. Open GarunX to check the status.",
    target: "customer",
    category: "PAYMENT",
  },
  FAMILY_RESEARCH_REFUND_PENDING_ADMIN: {
    title: "Family research refund awaiting processing",
    body: "A family research refund requires processing. Open the authorized GarunX dashboard to review the request.",
    target: "admin",
    permission: "family_research.refund",
    category: "PAYMENT",
  },
} as const;
export type ResearchEmailCode = keyof typeof RESEARCH_EMAIL_TEMPLATES;
export function researchEmailTemplate(code: string) {
  return Object.hasOwn(RESEARCH_EMAIL_TEMPLATES, code)
    ? RESEARCH_EMAIL_TEMPLATES[code as ResearchEmailCode]
    : null;
}
export function hasVerifiedResearchPayment(request: ResearchEmailState, requestId: string) {
  return (
    request.currency === "INR" &&
    Number.isFinite(request.amount) &&
    request.amount > 0 &&
    request.payment.provider === "CASHFREE" &&
    request.payment.orderId === "FR_" + requestId &&
    Boolean(request.payment.providerPaymentId && request.payment.paidAt)
  );
}
function refundPending(request: ResearchEmailState, requestId: string) {
  return (
    request.status === "CANCELLED" &&
    Boolean(request.cancelledAt) &&
    request.payment.status === "REFUND_PENDING" &&
    request.refund?.status === "PENDING" &&
    hasVerifiedResearchPayment(request, requestId) &&
    request.refund.amount === request.amount &&
    !request.refund.walletTransactionId &&
    !request.refund.refundedAt
  );
}
export function researchEmailCurrent(
  code: string,
  request: ResearchEmailState,
  requestId: string,
): boolean {
  switch (code) {
    case "FAMILY_RESEARCH_REQUEST_CREATED":
      return (
        request.status === "PENDING_PAYMENT" &&
        ["PENDING", "FAILED"].includes(request.payment.status) &&
        request.currency === "INR" &&
        Number.isFinite(request.amount) &&
        request.amount > 0 &&
        !request.payment.paidAt
      );
    case "FAMILY_RESEARCH_PAYMENT_CONFIRMED":
      // A receipt remains valid after completion, but not after cancellation/refund.
      return (
        ["IN_PROGRESS", "COMPLETED"].includes(request.status) &&
        request.payment.status === "PAID" &&
        hasVerifiedResearchPayment(request, requestId)
      );
    case "FAMILY_RESEARCH_PAID_ADMIN":
      return (
        request.status === "IN_PROGRESS" &&
        request.payment.status === "PAID" &&
        hasVerifiedResearchPayment(request, requestId)
      );
    case "FAMILY_RESEARCH_COMPLETED":
      return (
        request.status === "COMPLETED" &&
        Boolean(request.completedAt && request.resultMemberId) &&
        request.payment.status === "PAID" &&
        hasVerifiedResearchPayment(request, requestId)
      );
    case "FAMILY_RESEARCH_CANCELLED":
      return (
        request.status === "CANCELLED" &&
        Boolean(request.cancelledAt) &&
        ["PENDING", "FAILED"].includes(request.payment.status) &&
        !request.payment.paidAt &&
        !request.payment.providerPaymentId &&
        !request.refund
      );
    case "FAMILY_RESEARCH_REFUND_PENDING":
    case "FAMILY_RESEARCH_REFUND_PENDING_ADMIN":
      return refundPending(request, requestId);
    default:
      return false;
  }
}
const EVENT_CODES = {
  "FAMILY_RESEARCH.CREATED": ["FAMILY_RESEARCH_REQUEST_CREATED"],
  "FAMILY_RESEARCH.PAYMENT_CONFIRMED": [
    "FAMILY_RESEARCH_PAYMENT_CONFIRMED",
    "FAMILY_RESEARCH_PAID_ADMIN",
  ],
  "FAMILY_RESEARCH.COMPLETED": ["FAMILY_RESEARCH_COMPLETED"],
  "FAMILY_RESEARCH.CANCELLED": [
    "FAMILY_RESEARCH_CANCELLED",
    "FAMILY_RESEARCH_REFUND_PENDING",
    "FAMILY_RESEARCH_REFUND_PENDING_ADMIN",
  ],
  "FAMILY_RESEARCH.REFUND_PENDING": [
    "FAMILY_RESEARCH_REFUND_PENDING",
    "FAMILY_RESEARCH_REFUND_PENDING_ADMIN",
  ],
} as const;
export function researchEventCodes(event: string) {
  return Object.hasOwn(EVENT_CODES, event) ? EVENT_CODES[event as keyof typeof EVENT_CODES] : null;
}
export function researchEmailVariables(
  code: string,
  request: ResearchEmailState,
): Record<string, string> {
  const template = researchEmailTemplate(code);
  // Only monetary amount for the purchasing customer, never private family or gateway identifiers.
  return template?.target === "customer" && template.body.includes("{{amount}}")
    ? { amount: `INR ${request.amount.toFixed(2)}` }
    : {};
}

export function hasActiveResearchPermission(roles: unknown, permission: string): boolean {
  if (!Array.isArray(roles)) return false;
  return roles.some(
    (role) =>
      role?.isActive === true &&
      ((role.isSystem === true && role.key === "SUPER_ADMIN") ||
        (Array.isArray(role.permissions) &&
          role.permissions.some(
            (p: { isActive?: boolean; key?: string } | null) =>
              p?.isActive === true && p.key === permission,
          ))),
  );
}
