import { Types } from "mongoose";
interface CancelFamilyResearchParams {
    requestId: string;
    adminId: string;
    reason: string;
}
interface ProcessFamilyResearchRefundParams {
    requestId: string;
    adminId: string;
}
export declare class FamilyResearchRefundService {
    private static getRequest;
    private static formatResponse;
    private static generateRefundId;
    private static closeUnpaidOrder;
    static cancelRequest(params: CancelFamilyResearchParams): Promise<{
        requestId: Types.ObjectId;
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        amount: number;
        currency: "INR";
        orderId: string | null;
        cancellationReason: string | null;
        cancelledBy: Types.ObjectId | null;
        cancelledAt: Date | null;
        refund: {
            refundId: string;
            amount: number;
            status: import("../models/family-research-request.model.js").FamilyResearchRefundStatus;
            reason: string;
            initiatedBy: Types.ObjectId;
            initiatedAt: Date;
            processedBy: Types.ObjectId | null;
            walletTransactionId: Types.ObjectId | null;
            refundedAt: Date | null;
            failureReason: string | null;
        } | null;
    }>;
    static processRefund(params: ProcessFamilyResearchRefundParams): Promise<{
        requestId: Types.ObjectId;
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        amount: number;
        currency: "INR";
        orderId: string | null;
        cancellationReason: string | null;
        cancelledBy: Types.ObjectId | null;
        cancelledAt: Date | null;
        refund: {
            refundId: string;
            amount: number;
            status: import("../models/family-research-request.model.js").FamilyResearchRefundStatus;
            reason: string;
            initiatedBy: Types.ObjectId;
            initiatedAt: Date;
            processedBy: Types.ObjectId | null;
            walletTransactionId: Types.ObjectId | null;
            refundedAt: Date | null;
            failureReason: string | null;
        } | null;
    }>;
}
export {};
//# sourceMappingURL=family-research-refund.service.d.ts.map