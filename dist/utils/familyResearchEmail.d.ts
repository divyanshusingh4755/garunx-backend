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
export declare const RESEARCH_EMAIL_TEMPLATES: {
    readonly FAMILY_RESEARCH_REQUEST_CREATED: {
        readonly title: "Family research request received";
        readonly body: "Your family member research request has been created. The fee is {{amount}}. Research begins after payment is verified. Open GarunX to review the request and pay securely.";
        readonly target: "customer";
        readonly category: "SYSTEM";
    };
    readonly FAMILY_RESEARCH_PAYMENT_CONFIRMED: {
        readonly title: "Family research payment confirmed";
        readonly body: "Your payment of {{amount}} has been verified. Your research request has passed payment verification. Open GarunX to view the latest status.";
        readonly target: "customer";
        readonly category: "PAYMENT";
    };
    readonly FAMILY_RESEARCH_PAID_ADMIN: {
        readonly title: "Paid family research request";
        readonly body: "A paid family research request is awaiting processing. Open the authorized GarunX dashboard to review it.";
        readonly target: "admin";
        readonly permission: "family_research.read";
        readonly category: "PAYMENT";
    };
    readonly FAMILY_RESEARCH_COMPLETED: {
        readonly title: "Family research completed";
        readonly body: "Your family member research has been completed. Sign in to GarunX to review the result securely.";
        readonly target: "customer";
        readonly category: "SYSTEM";
    };
    readonly FAMILY_RESEARCH_CANCELLED: {
        readonly title: "Family research cancelled";
        readonly body: "Your unpaid family research request has been cancelled. Open GarunX to review its latest status.";
        readonly target: "customer";
        readonly category: "SYSTEM";
    };
    readonly FAMILY_RESEARCH_REFUND_PENDING: {
        readonly title: "Family research refund pending";
        readonly body: "Your family research request was cancelled and your verified payment of {{amount}} is awaiting refund processing. Once processed, the refund will be credited to your GarunX wallet. Open GarunX to check the status.";
        readonly target: "customer";
        readonly category: "PAYMENT";
    };
    readonly FAMILY_RESEARCH_REFUND_PENDING_ADMIN: {
        readonly title: "Family research refund awaiting processing";
        readonly body: "A family research refund requires processing. Open the authorized GarunX dashboard to review the request.";
        readonly target: "admin";
        readonly permission: "family_research.refund";
        readonly category: "PAYMENT";
    };
};
export type ResearchEmailCode = keyof typeof RESEARCH_EMAIL_TEMPLATES;
export declare function researchEmailTemplate(code: string): {
    readonly title: "Family research request received";
    readonly body: "Your family member research request has been created. The fee is {{amount}}. Research begins after payment is verified. Open GarunX to review the request and pay securely.";
    readonly target: "customer";
    readonly category: "SYSTEM";
} | {
    readonly title: "Family research payment confirmed";
    readonly body: "Your payment of {{amount}} has been verified. Your research request has passed payment verification. Open GarunX to view the latest status.";
    readonly target: "customer";
    readonly category: "PAYMENT";
} | {
    readonly title: "Paid family research request";
    readonly body: "A paid family research request is awaiting processing. Open the authorized GarunX dashboard to review it.";
    readonly target: "admin";
    readonly permission: "family_research.read";
    readonly category: "PAYMENT";
} | {
    readonly title: "Family research completed";
    readonly body: "Your family member research has been completed. Sign in to GarunX to review the result securely.";
    readonly target: "customer";
    readonly category: "SYSTEM";
} | {
    readonly title: "Family research cancelled";
    readonly body: "Your unpaid family research request has been cancelled. Open GarunX to review its latest status.";
    readonly target: "customer";
    readonly category: "SYSTEM";
} | {
    readonly title: "Family research refund pending";
    readonly body: "Your family research request was cancelled and your verified payment of {{amount}} is awaiting refund processing. Once processed, the refund will be credited to your GarunX wallet. Open GarunX to check the status.";
    readonly target: "customer";
    readonly category: "PAYMENT";
} | {
    readonly title: "Family research refund awaiting processing";
    readonly body: "A family research refund requires processing. Open the authorized GarunX dashboard to review the request.";
    readonly target: "admin";
    readonly permission: "family_research.refund";
    readonly category: "PAYMENT";
} | null;
export declare function hasVerifiedResearchPayment(request: ResearchEmailState, requestId: string): boolean;
export declare function researchEmailCurrent(code: string, request: ResearchEmailState, requestId: string): boolean;
export declare function researchEventCodes(event: string): readonly ["FAMILY_RESEARCH_REQUEST_CREATED"] | readonly ["FAMILY_RESEARCH_PAYMENT_CONFIRMED", "FAMILY_RESEARCH_PAID_ADMIN"] | readonly ["FAMILY_RESEARCH_COMPLETED"] | readonly ["FAMILY_RESEARCH_CANCELLED", "FAMILY_RESEARCH_REFUND_PENDING", "FAMILY_RESEARCH_REFUND_PENDING_ADMIN"] | readonly ["FAMILY_RESEARCH_REFUND_PENDING", "FAMILY_RESEARCH_REFUND_PENDING_ADMIN"] | null;
export declare function researchEmailVariables(code: string, request: ResearchEmailState): Record<string, string>;
export declare function hasActiveResearchPermission(roles: unknown, permission: string): boolean;
//# sourceMappingURL=familyResearchEmail.d.ts.map