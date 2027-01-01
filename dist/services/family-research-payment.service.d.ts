import mongoose from "mongoose";
import { Types } from "mongoose";
export declare class FamilyResearchPaymentService {
    private static readonly ORDER_PREFIX;
    static isResearchOrder(orderId: string): boolean;
    private static hasVerifiedPayment;
    private static generateOrderId;
    private static amountsMatch;
    private static getCustomerRequest;
    private static validateOrder;
    private static findCashfreeOrder;
    static createPaymentOrder(requestId: string, customerId: string): Promise<{
        requestId: Types.ObjectId;
        orderId: string | null;
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        amount: number;
        currency: "INR";
        providerPaymentId: string | null;
        paymentMethod: string | null;
        paidAt: Date | null;
        cashfreeOrderStatus: string | null;
        isPaid: boolean;
        paymentReceived: boolean;
        reconciliationState: "WAITING" | "CLOSED" | "REVIEW_REQUIRED" | null;
        canRetry: boolean;
    } | {
        requestId: Types.ObjectId;
        orderId: string;
        paymentSessionId: any;
        amount: number;
        currency: "INR";
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        cashfreeOrderStatus: any;
        paymentExpiresAt: any;
    }>;
    static syncPayment(orderId: string, resolution?: {
        id: string;
        actorId: string;
        reason: string;
    }): Promise<{
        confirmed: boolean;
        cashfreeOrderStatus: any;
    }>;
    static applyPaymentIncident(id: string, actorId: string, reason: string): Promise<(mongoose.Document<unknown, {}, {
        _id: string;
        status: "RESOLVED" | "OPEN";
        reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
        providerOrderId: string;
        providerPaymentId: string;
        amount?: number | null;
        bookingId?: Types.ObjectId | null;
        currency?: string | null;
        firstSeenAt?: NativeDate | null;
        lastSeenAt?: NativeDate | null;
        researchRequestId?: Types.ObjectId | null;
        resolution?: {
            providerRefundIds: string[];
            reason?: string | null;
            resolvedAt?: NativeDate | null;
            actorId?: Types.ObjectId | null;
            action?: string | null;
        } | null;
    }, {
        id: string;
    }, {
        versionKey: false;
    }> & Omit<{
        _id: string;
        status: "RESOLVED" | "OPEN";
        reason: "LATE_PAYMENT" | "SUPERSEDED_ORDER" | "AMOUNT_MISMATCH" | "CART_STATE_CONFLICT" | "DUPLICATE_CAPTURE";
        providerOrderId: string;
        providerPaymentId: string;
        amount?: number | null;
        bookingId?: Types.ObjectId | null;
        currency?: string | null;
        firstSeenAt?: NativeDate | null;
        lastSeenAt?: NativeDate | null;
        researchRequestId?: Types.ObjectId | null;
        resolution?: {
            providerRefundIds: string[];
            reason?: string | null;
            resolvedAt?: NativeDate | null;
            actorId?: Types.ObjectId | null;
            action?: string | null;
        } | null;
    } & Required<{
        _id: string;
    }>, "id"> & {
        id: string;
    }) | null>;
    private static incidentKey;
    private static recordIncident;
    static reconcilePendingPayments(): Promise<{
        processed: number;
        failed: number;
    }>;
    static getPaymentStatus(requestId: string, customerId: string): Promise<{
        requestId: Types.ObjectId;
        orderId: string | null;
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        amount: number;
        currency: "INR";
        providerPaymentId: string | null;
        paymentMethod: string | null;
        paidAt: Date | null;
        cashfreeOrderStatus: string | null;
        isPaid: boolean;
        paymentReceived: boolean;
        reconciliationState: "WAITING" | "CLOSED" | "REVIEW_REQUIRED" | null;
        canRetry: boolean;
    }>;
}
//# sourceMappingURL=family-research-payment.service.d.ts.map