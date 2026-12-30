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
    static syncPayment(orderId: string): Promise<{
        confirmed: boolean;
        cashfreeOrderStatus: any;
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
    }>;
}
//# sourceMappingURL=family-research-payment.service.d.ts.map