// Notification policy only. The ledger and withdrawal state machines remain authoritative.
export const WALLET_CODES = {
  COORDINATOR_EARNING: "WALLET_COORDINATOR_EARNING",
  ADMIN_CREDIT: "WALLET_ADMIN_CREDIT",
  COORDINATOR_EARNING_REVERSAL: "WALLET_ADMIN_DEBIT",
  ADMIN_DEBIT: "WALLET_ADMIN_DEBIT",
  FAMILY_RESEARCH_REFUND: "WALLET_FAMILY_RESEARCH_REFUND",
  WITHDRAWAL_REVERSAL: "WALLET_WITHDRAWAL_REVERSAL",
} as const;

export const WITHDRAWAL_STATES = {
  WITHDRAWAL_REQUESTED: "PENDING",
  WITHDRAWAL_APPROVED: "APPROVED",
  WITHDRAWAL_PROCESSING: "PROCESSING",
  WITHDRAWAL_PAID: "PAID",
  WITHDRAWAL_REJECTED: "REJECTED",
  WITHDRAWAL_CANCELLED: "CANCELLED",
  WITHDRAWAL_PENDING_ADMIN: "PENDING",
} as const;

export const WITHDRAWAL_EVENT_CODES = {
  "WITHDRAWAL.REQUESTED": "WITHDRAWAL_REQUESTED",
  "WITHDRAWAL.APPROVED": "WITHDRAWAL_APPROVED",
  "WITHDRAWAL.PROCESSING": "WITHDRAWAL_PROCESSING",
  "WITHDRAWAL.PAID": "WITHDRAWAL_PAID",
  "WITHDRAWAL.REJECTED": "WITHDRAWAL_REJECTED",
  "WITHDRAWAL.CANCELLED": "WITHDRAWAL_CANCELLED",
} as const;

export const FINANCIAL_EMAIL_CODES: ReadonlySet<string> = new Set([
  ...Object.values(WALLET_CODES),
  ...Object.keys(WITHDRAWAL_STATES),
]);

export function walletTemplate(type: string, direction: string): string | null {
  // Booking refunds already have PAYMENT_REFUNDED email. A withdrawal debit is handled
  // by WITHDRAWAL_PAID, not by a second wallet debit notification.
  if (
    (type === "BOOKING_REFUND" && direction === "CREDIT") ||
    (type === "WITHDRAWAL" && direction === "DEBIT")
  )
    return null;
  if (!Object.hasOwn(WALLET_CODES, type)) throw new Error("Unsupported wallet transaction type");
  const expected =
    type === "ADMIN_DEBIT" || type === "COORDINATOR_EARNING_REVERSAL" ? "DEBIT" : "CREDIT";
  if (direction !== expected) throw new Error("Invalid wallet transaction direction");
  return WALLET_CODES[type as keyof typeof WALLET_CODES];
}

export function withdrawalState(code: string): string | undefined {
  return Object.hasOwn(WITHDRAWAL_STATES, code)
    ? WITHDRAWAL_STATES[code as keyof typeof WITHDRAWAL_STATES]
    : undefined;
}

export function formatWalletAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0)
    throw new Error("Invalid financial notification amount");
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount);
}

export function hasWithdrawalApproval(roles: unknown): boolean {
  if (!Array.isArray(roles)) return false;
  return roles.some(
    (role) =>
      role?.isActive === true &&
      ((role.isSystem === true && role.key === "SUPER_ADMIN") ||
        (Array.isArray(role.permissions) &&
          role.permissions.some(
            (p: { isActive?: boolean; key?: string } | null) =>
              p?.isActive === true && p.key === "wallet.withdrawal.approve",
          ))),
  );
}
