import { Types, type Document } from "mongoose";
import { FamilyLinkRelation } from "../types/enums.js";
export type FamilyResearchRequestStatus = "PENDING_PAYMENT" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type FamilyResearchPaymentStatus = "PENDING" | "PAID" | "FAILED" | "REFUND_PENDING" | "REFUNDED" | "REFUND_FAILED";
export type FamilyResearchRefundStatus = "PENDING" | "SUCCESS" | "FAILED";
export interface IFamilyResearchPayment {
    status: FamilyResearchPaymentStatus;
    provider: "CASHFREE";
    orderId?: string | null;
    previousOrderIds?: string[];
    orderVersion?: number;
    reconciliationState?: "WAITING" | "CLOSED" | "REVIEW_REQUIRED";
    nextReconciliationAt?: Date;
    reconciliationCheckedAt?: Date;
    providerPaymentId?: string | null;
    paymentSessionId?: string | null;
    paymentMethod?: string | null;
    paidAt?: Date | null;
}
export interface IFamilyResearchRefund {
    refundId: string;
    amount: number;
    status: FamilyResearchRefundStatus;
    reason: string;
    initiatedBy: Types.ObjectId;
    initiatedAt: Date;
    processedBy?: Types.ObjectId | null;
    walletTransactionId?: Types.ObjectId | null;
    refundedAt?: Date | null;
    failureReason?: string | null;
}
export interface IFamilyResearchRequest extends Document {
    treeOwnerId: Types.ObjectId;
    customerId: Types.ObjectId;
    createdBy: Types.ObjectId;
    bookingId?: Types.ObjectId | null;
    relatedToMemberId: Types.ObjectId;
    relationshipToMember: FamilyLinkRelation;
    description?: string | null;
    status: FamilyResearchRequestStatus;
    amount: number;
    currency: "INR";
    payment: IFamilyResearchPayment;
    refund?: IFamilyResearchRefund | null;
    resultMemberId?: Types.ObjectId | null;
    adminNotes?: string | null;
    completedBy?: Types.ObjectId | null;
    completedAt?: Date | null;
    cancelledBy?: Types.ObjectId | null;
    cancelledAt?: Date | null;
    cancellationReason?: string | null;
    createdAt: Date;
    updatedAt: Date;
}
export declare const FamilyResearchRequest: import("mongoose").Model<IFamilyResearchRequest, {}, {}, {}, Document<unknown, {}, IFamilyResearchRequest, {}, import("mongoose").DefaultSchemaOptions> & IFamilyResearchRequest & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
} & {
    id: string;
}, any, IFamilyResearchRequest>;
//# sourceMappingURL=family-research-request.model.d.ts.map