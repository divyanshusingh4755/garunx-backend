import { Schema, Types, model, type Document } from "mongoose";
import { FamilyLinkRelation } from "../types/enums.js";

// Research request statuses
export type FamilyResearchRequestStatus = "PENDING_PAYMENT" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

// Payment statuses
export type FamilyResearchPaymentStatus = "PENDING" | "PAID" | "FAILED" | "REFUND_PENDING" | "REFUNDED" | "REFUND_FAILED";

// Refund statuses
export type FamilyResearchRefundStatus = "PENDING" | "SUCCESS" | "FAILED";

// Payment interface
export interface IFamilyResearchPayment {
    status: FamilyResearchPaymentStatus;
    provider: "CASHFREE";
    orderId?: string | null;
    providerPaymentId?: string | null;
    paymentSessionId?: string | null;
    paymentMethod?: string | null;
    paidAt?: Date | null;
}

// Refund interface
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

// Main request interface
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

// Payment schema
const paymentSchema = new Schema<IFamilyResearchPayment>(
    {
        status: {
            type: String,
            enum: ["PENDING", "PAID", "FAILED", "REFUND_PENDING", "REFUNDED", "REFUND_FAILED"],
            default: "PENDING",
            required: true,
        },

        provider: {
            type: String,
            enum: ["CASHFREE"],
            default: "CASHFREE",
            required: true,
        },

        orderId: {
            type: String,
            trim: true,
            default: null,
        },

        providerPaymentId: {
            type: String,
            trim: true,
            default: null,
        },

        paymentSessionId: {
            type: String,
            default: null,
            select: false,
        },

        paymentMethod: {
            type: String,
            trim: true,
            default: null,
        },

        paidAt: {
            type: Date,
            default: null,
        },
    },
    {
        _id: false,
    },
);

// Refund schema
const familyResearchRefundSchema = new Schema<IFamilyResearchRefund>(
    {
        refundId: {
            type: String,
            required: true,
            trim: true,
        },

        amount: {
            type: Number,
            required: true,
            min: 1,
        },

        status: {
            type: String,
            enum: ["PENDING", "SUCCESS", "FAILED"],
            required: true,
            default: "PENDING",
        },

        reason: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },

        initiatedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        initiatedAt: {
            type: Date,
            required: true,
            default: Date.now,
        },

        processedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        walletTransactionId: {
            type: Schema.Types.ObjectId,
            ref: "WalletTransaction",
            default: null,
        },

        refundedAt: {
            type: Date,
            default: null,
        },

        failureReason: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: null,
        },
    },
    {
        _id: false,
    },
);

// Main research request schema
const familyResearchRequestSchema = new Schema<IFamilyResearchRequest>(
    {
        treeOwnerId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },

        customerId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },

        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            immutable: true,
        },

        bookingId: {
            type: Schema.Types.ObjectId,
            ref: "Booking",
            default: null,
            immutable: true,
        },

        relatedToMemberId: {
            type: Schema.Types.ObjectId,
            ref: "FamilyMember",
            required: true,
            immutable: true,
        },

        relationshipToMember: {
            type: String,
            enum: Object.values(FamilyLinkRelation),
            required: true,
            immutable: true,
        },

        description: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: null,
        },

        status: {
            type: String,
            enum: ["PENDING_PAYMENT", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
            default: "PENDING_PAYMENT",
            required: true,
        },

        amount: {
            type: Number,
            required: true,
            min: 1,
            immutable: true,
            validate: {
                validator: (value: number) => Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
                message: "Amount must have at most two decimal places",
            },
        },

        currency: {
            type: String,
            enum: ["INR"],
            default: "INR",
            required: true,
            immutable: true,
        },

        payment: {
            type: paymentSchema,
            required: true,
            default: () => ({}),
        },

        refund: {
            type: familyResearchRefundSchema,
            default: null,
        },

        resultMemberId: {
            type: Schema.Types.ObjectId,
            ref: "FamilyMember",
            default: null,
        },

        adminNotes: {
            type: String,
            trim: true,
            maxlength: 5000,
            default: null,
            select: false,
        },

        completedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        completedAt: {
            type: Date,
            default: null,
        },

        cancelledBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        cancelledAt: {
            type: Date,
            default: null,
        },

        cancellationReason: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: null,
        },
    },
    {
        timestamps: true,
    },
);

// Database indexes

// Customer request listing.
familyResearchRequestSchema.index({ customerId: 1, status: 1, createdAt: -1 });

// Requests associated with a family tree.
familyResearchRequestSchema.index({ treeOwnerId: 1, createdAt: -1 });

// Booking-based research requests.
familyResearchRequestSchema.index({ bookingId: 1, createdAt: -1 });

// Admin request listing.
familyResearchRequestSchema.index({ status: 1, createdAt: -1 });

// Payment and refund reconciliation.
familyResearchRequestSchema.index({ "payment.status": 1, updatedAt: 1 });

// Existing research requests for a relationship.
familyResearchRequestSchema.index({ relatedToMemberId: 1, relationshipToMember: 1, status: 1 });

// Prevent duplicate Cashfree order IDs.
familyResearchRequestSchema.index(
    { "payment.orderId": 1 },
    {
        unique: true,
        partialFilterExpression: { "payment.orderId": { $type: "string" } },
    },
);

// Prevent duplicate successful payment references.
familyResearchRequestSchema.index(
    { "payment.providerPaymentId": 1 },
    {
        unique: true,
        partialFilterExpression: { "payment.providerPaymentId": { $type: "string" } },
    },
);

// Prevent duplicate refund IDs.
familyResearchRequestSchema.index(
    { "refund.refundId": 1 },
    {
        unique: true,
        partialFilterExpression: { "refund.refundId": { $type: "string" } },
    },
);

familyResearchRequestSchema.index(
    {
        treeOwnerId: 1,
        customerId: 1,
        relatedToMemberId: 1,
        relationshipToMember: 1,
        description: 1,
    },
    {
        name: "unique_active_family_research_request",
        unique: true,
        partialFilterExpression: {
            status: {
                $in: [
                    "PENDING_PAYMENT",
                    "IN_PROGRESS",
                ],
            },
        },
    },
);

familyResearchRequestSchema.index(
    { resultMemberId: 1 },
    {
        name: "unique_research_result_member",
        unique: true,
        partialFilterExpression: {
            resultMemberId: { $type: "objectId" },
        },
    },
);

familyResearchRequestSchema.index(
    {
        "refund.walletTransactionId": 1,
    },
    {
        name: "unique_family_research_wallet_refund",
        unique: true,

        partialFilterExpression: {
            "refund.walletTransactionId": {
                $type: "objectId",
            },
        },
    },
);

export const FamilyResearchRequest = model<IFamilyResearchRequest>("FamilyResearchRequest", familyResearchRequestSchema);