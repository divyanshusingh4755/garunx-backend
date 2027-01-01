export declare const WALLET_CODES: {
    readonly COORDINATOR_EARNING: "WALLET_COORDINATOR_EARNING";
    readonly ADMIN_CREDIT: "WALLET_ADMIN_CREDIT";
    readonly COORDINATOR_EARNING_REVERSAL: "WALLET_ADMIN_DEBIT";
    readonly ADMIN_DEBIT: "WALLET_ADMIN_DEBIT";
    readonly FAMILY_RESEARCH_REFUND: "WALLET_FAMILY_RESEARCH_REFUND";
    readonly WITHDRAWAL_REVERSAL: "WALLET_WITHDRAWAL_REVERSAL";
};
export declare const WITHDRAWAL_STATES: {
    readonly WITHDRAWAL_REQUESTED: "PENDING";
    readonly WITHDRAWAL_APPROVED: "APPROVED";
    readonly WITHDRAWAL_PROCESSING: "PROCESSING";
    readonly WITHDRAWAL_PAID: "PAID";
    readonly WITHDRAWAL_REJECTED: "REJECTED";
    readonly WITHDRAWAL_CANCELLED: "CANCELLED";
    readonly WITHDRAWAL_PENDING_ADMIN: "PENDING";
};
export declare const WITHDRAWAL_EVENT_CODES: {
    readonly "WITHDRAWAL.REQUESTED": "WITHDRAWAL_REQUESTED";
    readonly "WITHDRAWAL.APPROVED": "WITHDRAWAL_APPROVED";
    readonly "WITHDRAWAL.PROCESSING": "WITHDRAWAL_PROCESSING";
    readonly "WITHDRAWAL.PAID": "WITHDRAWAL_PAID";
    readonly "WITHDRAWAL.REJECTED": "WITHDRAWAL_REJECTED";
    readonly "WITHDRAWAL.CANCELLED": "WITHDRAWAL_CANCELLED";
};
export declare const FINANCIAL_EMAIL_CODES: ReadonlySet<string>;
export declare function walletTemplate(type: string, direction: string): string | null;
export declare function withdrawalState(code: string): string | undefined;
export declare function formatWalletAmount(amount: number): string;
export declare function hasWithdrawalApproval(roles: unknown): boolean;
//# sourceMappingURL=walletNotificationPolicy.d.ts.map