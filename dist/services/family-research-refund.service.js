import { BookingPaymentIncident } from "../models/booking-payment-incident.model.js";
import { terminalWithoutCapture } from "./payment-incident-evidence.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { withResearchEmailEvent } from "./family-research-email-outbox.service.js";
import { Types } from "mongoose";
import { FamilyResearchRequest, } from "../models/family-research-request.model.js";
import { CashfreeService } from "./cashfree.service.js";
import { FamilyResearchPaymentService } from "./family-research-payment.service.js";
import { HttpError } from "../utils/httpError.js";
import { FamilyResearchNotificationService } from "./family-research-notification.service.js";
import mongoose from "mongoose";
import { WalletService } from "./wallet.service.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { Role } from "../types/rbac.js";
export class FamilyResearchRefundService {
    // Validate and fetch research request
    static async getRequest(requestId) {
        if (!Types.ObjectId.isValid(requestId)) {
            throw new HttpError(400, "Invalid research request ID");
        }
        const request = await FamilyResearchRequest.findById(requestId);
        if (!request) {
            throw new HttpError(404, "Research request not found");
        }
        return request;
    }
    // Format response
    static formatResponse(request) {
        return {
            requestId: request._id,
            status: request.status,
            paymentStatus: request.payment.status,
            amount: request.amount,
            currency: request.currency,
            orderId: request.payment.orderId ?? null,
            cancellationReason: request.cancellationReason ?? null,
            cancelledBy: request.cancelledBy ?? null,
            cancelledAt: request.cancelledAt ?? null,
            refund: request.refund
                ? {
                    refundId: request.refund.refundId,
                    amount: request.refund.amount,
                    status: request.refund.status,
                    reason: request.refund.reason,
                    initiatedBy: request.refund.initiatedBy,
                    initiatedAt: request.refund.initiatedAt,
                    processedBy: request.refund.processedBy ?? null,
                    walletTransactionId: request.refund.walletTransactionId ?? null,
                    refundedAt: request.refund.refundedAt ?? null,
                    failureReason: request.refund.failureReason ?? null,
                }
                : null,
        };
    }
    // Deterministic refund ID
    static generateRefundId(requestId) {
        return `FR_REF_${requestId}`;
    }
    // Confirm unpaid order cannot accept payment
    static async closeUnpaidOrder(request) {
        const orderId = request.payment.orderId;
        if (request.payment.reconciliationState === "REVIEW_REQUIRED")
            throw new HttpError(409, "Resolve research payment incident before cancellation");
        // No payment order has been reserved.
        if (!orderId) {
            return "UNPAID";
        }
        let order;
        try {
            order = await CashfreeService.getOrder(orderId);
        }
        catch (error) {
            if (error?.statusCode === 404) {
                // An order creation operation may still be running. Do not cancel yet.
                throw new HttpError(409, "Payment order creation is unresolved. Retry cancellation after reconciliation");
            }
            throw error;
        }
        if (order.order_id !== orderId) {
            throw new HttpError(409, "Cashfree order ID mismatch");
        }
        if (order.order_status === "PAID") {
            if (request.payment.reconciliationState === "CLOSED" && !request.payment.providerPaymentId) {
                const captures = await CashfreeService.listOrderPayments(orderId);
                if (captures.length &&
                    captures.every((p) => p.payment_status === "SUCCESS" ||
                        ["FAILED", "USER_DROPPED", "VOID", "CANCELLED"].includes(p.payment_status))) {
                    const successful = captures.filter((p) => p.payment_status === "SUCCESS");
                    const resolved = await BookingPaymentIncident.countDocuments({
                        researchRequestId: request._id,
                        providerOrderId: orderId,
                        status: "RESOLVED",
                        "resolution.action": "RECORD_GATEWAY_REFUND",
                        providerPaymentId: { $in: successful.map((p) => String(p.cf_payment_id)) },
                    });
                    if (successful.length && resolved === successful.length)
                        return "UNPAID";
                }
            }
            return "PAID";
        }
        if (order.order_status === "ACTIVE") {
            try {
                await CashfreeService.terminateOrder(orderId);
            }
            catch (error) {
                // Payment may have completed while termination was being requested.
                const latest = await CashfreeService.getOrder(orderId);
                if (latest.order_id === orderId && latest.order_status === "PAID") {
                    return "PAID";
                }
                if (latest.order_id !== orderId ||
                    !["TERMINATED", "EXPIRED"].includes(latest.order_status)) {
                    throw error;
                }
            }
            // Verify final status independently.
            order = await CashfreeService.getOrder(orderId);
        }
        if (order.order_id !== orderId) {
            throw new HttpError(409, "Cashfree order ID mismatch");
        }
        if (order.order_status === "PAID") {
            return "PAID";
        }
        if (!["TERMINATED", "EXPIRED"].includes(order.order_status)) {
            throw new HttpError(409, "Payment order is not yet safely closed. Please retry cancellation");
        }
        // Additional check for successful transactions.
        const attempts = await CashfreeService.listOrderPayments(orderId);
        if (attempts.some((p) => p.payment_status === "SUCCESS"))
            return "PAID";
        if (!terminalWithoutCapture(order.order_status, attempts))
            throw new HttpError(409, "Payment attempt remains unresolved");
        return "UNPAID";
    }
    // ADMIN: Cancel research request
    static async cancelRequest(params) {
        const { requestId, adminId, reason } = params;
        if (!Types.ObjectId.isValid(adminId)) {
            throw new HttpError(401, "Unauthorized");
        }
        const cancellationReason = reason?.trim();
        if (!cancellationReason || cancellationReason.length > 1000) {
            throw new HttpError(400, "Valid cancellation reason is required");
        }
        let request = await this.getRequest(requestId);
        const adminObjectId = new Types.ObjectId(adminId);
        // Completed requests cannot be cancelled.
        if (request.status === "COMPLETED") {
            throw new HttpError(409, "Completed research requests cannot be cancelled");
        }
        // Repeated cancellation is idempotent.
        if (request.status === "CANCELLED") {
            await FamilyResearchNotificationService.syncNotifications(request._id.toString());
            return this.formatResponse(request);
        }
        // Unpaid request
        // Unpaid request
        if (request.status === "PENDING_PAYMENT") {
            const orderResult = await this.closeUnpaidOrder(request);
            if (orderResult === "PAID") {
                const confirmation = await FamilyResearchPaymentService.syncPayment(request.payment.orderId);
                if (!confirmation.confirmed) {
                    throw new HttpError(409, "Payment confirmation is pending. Retry cancellation after reconciliation");
                }
                request = await this.getRequest(requestId);
            }
            else {
                const cancelled = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_CANCELLED, (session) => FamilyResearchRequest.findOneAndUpdate({
                    _id: request._id,
                    status: "PENDING_PAYMENT",
                    "payment.status": { $in: ["PENDING", "FAILED"] },
                    "payment.orderId": request.payment.orderId ?? null,
                }, {
                    $set: {
                        status: "CANCELLED",
                        cancelledBy: adminObjectId,
                        cancelledAt: new Date(),
                        cancellationReason,
                        "payment.paymentSessionId": null,
                        refund: null,
                    },
                }, {
                    new: true,
                    runValidators: true,
                    session,
                }).exec(), (result) => result?._id.toString() ?? null);
                if (!cancelled) {
                    const latest = await this.getRequest(requestId);
                    if (latest.status === "CANCELLED") {
                        await FamilyResearchNotificationService.syncNotifications(latest._id.toString());
                        return this.formatResponse(latest);
                    }
                    throw new HttpError(409, "Research request state changed. Please retry cancellation");
                }
                await FamilyResearchNotificationService.syncNotifications(cancelled._id.toString());
                return this.formatResponse(cancelled);
            }
        }
        // Paid request
        if (request.status === "CANCELLED") {
            await FamilyResearchNotificationService.syncNotifications(request._id.toString());
            return this.formatResponse(request);
        }
        if (request.status !== "IN_PROGRESS" ||
            request.payment.status !== "PAID" ||
            !request.payment.orderId ||
            !request.payment.providerPaymentId ||
            !request.payment.paidAt ||
            request.refund != null ||
            request.resultMemberId != null) {
            throw new HttpError(409, "Research request is not eligible for cancellation and refund");
        }
        const refundId = this.generateRefundId(request._id.toString());
        const now = new Date();
        // Cancel research and raise refund request. No wallet credit or Cashfree refund occurs here.
        const cancelled = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_CANCELLED, (session) => FamilyResearchRequest.findOneAndUpdate({
            _id: request._id,
            status: "IN_PROGRESS",
            "payment.status": "PAID",
            resultMemberId: null,
            refund: null,
        }, {
            $set: {
                status: "CANCELLED",
                cancelledBy: adminObjectId,
                cancelledAt: now,
                cancellationReason,
                "payment.status": "REFUND_PENDING",
                "payment.paymentSessionId": null,
                refund: {
                    refundId,
                    amount: request.amount,
                    status: "PENDING",
                    reason: cancellationReason,
                    initiatedBy: adminObjectId,
                    initiatedAt: now,
                    processedBy: null,
                    walletTransactionId: null,
                    refundedAt: null,
                    failureReason: null,
                },
            },
        }, {
            new: true,
            runValidators: true,
            session,
        }).exec(), (result) => result?._id.toString() ?? null);
        if (!cancelled) {
            const latest = await this.getRequest(requestId);
            if (latest.status === "CANCELLED") {
                await FamilyResearchNotificationService.syncNotifications(latest._id.toString());
                return this.formatResponse(latest);
            }
            throw new HttpError(409, "Research request state changed before cancellation");
        }
        await FamilyResearchNotificationService.syncNotifications(cancelled._id.toString());
        return this.formatResponse(cancelled);
    }
    // ADMIN: Manually process research wallet refund
    static async processRefund(params) {
        const { requestId, adminId } = params;
        if (!Types.ObjectId.isValid(requestId)) {
            throw new HttpError(400, "Invalid research request ID");
        }
        if (!Types.ObjectId.isValid(adminId)) {
            throw new HttpError(401, "Unauthorized");
        }
        const requestObjectId = new Types.ObjectId(requestId);
        const adminObjectId = new Types.ObjectId(adminId);
        const session = await mongoose.startSession();
        let result;
        try {
            await session.withTransaction(async () => {
                // Reset response for each transaction attempt.
                result = undefined;
                // 1. Fetch request inside the transaction.
                const request = await FamilyResearchRequest.findById(requestObjectId).session(session);
                if (!request) {
                    throw new HttpError(404, "Research request not found");
                }
                // 2. Handle repeated refund requests.
                if (request.status === "CANCELLED" && request.payment.status === "REFUNDED") {
                    if (request.refund?.status !== "SUCCESS" ||
                        !request.refund.walletTransactionId ||
                        !request.refund.refundedAt ||
                        !request.refund.processedBy ||
                        request.refund.amount !== request.amount) {
                        throw new HttpError(409, "Research refund contains an inconsistent completed state");
                    }
                    const existingTransaction = await WalletTransaction.findOne({
                        _id: request.refund.walletTransactionId,
                        ownerId: request.customerId,
                        ownerRole: Role.USER,
                        type: "FAMILY_RESEARCH_REFUND",
                        direction: "CREDIT",
                        familyResearchRequestId: request._id,
                        amount: request.amount,
                        reference: request.refund.refundId,
                        idempotencyKey: `FAMILY_RESEARCH_REFUND:${request._id.toString()}`,
                    })
                        .session(session)
                        .lean();
                    if (!existingTransaction) {
                        throw new HttpError(409, "Completed research refund wallet transaction could not be verified");
                    }
                    result = this.formatResponse(request);
                    return;
                }
                // 3. Research must already be cancelled.
                if (request.status !== "CANCELLED") {
                    throw new HttpError(409, "Only cancelled research requests can be refunded");
                }
                // 4. Refund must have been raised.
                if (request.payment.status !== "REFUND_PENDING" || request.refund?.status !== "PENDING") {
                    throw new HttpError(409, "No pending refund request is available");
                }
                // 5. Verify successful original payment.
                if (!request.payment.orderId ||
                    !request.payment.providerPaymentId ||
                    !request.payment.paidAt ||
                    request.payment.provider !== "CASHFREE") {
                    throw new HttpError(409, "Original payment has not been verified");
                }
                // 6. Prevent refunding completed research or inconsistent refund records.
                if (request.resultMemberId ||
                    request.completedAt ||
                    request.refund.walletTransactionId ||
                    request.refund.refundedAt ||
                    request.refund.processedBy) {
                    throw new HttpError(409, "Research request contains an inconsistent refund state");
                }
                // 7. Verify original refund amount.
                const refundAmount = request.refund.amount;
                if (!Number.isFinite(refundAmount) ||
                    refundAmount <= 0 ||
                    refundAmount !== request.amount ||
                    request.currency !== "INR") {
                    throw new HttpError(409, "Invalid research refund amount");
                }
                const expectedRefundId = this.generateRefundId(request._id.toString());
                if (request.refund.refundId !== expectedRefundId) {
                    throw new HttpError(409, "Invalid family research refund reference");
                }
                if (!new RegExp(`^FR_${request._id.toString()}(?:_[2-5])?$`).test(request.payment.orderId)) {
                    throw new HttpError(409, "Invalid family research payment reference");
                }
                // 8. Credit the original paying customer's existing GarunX wallet.
                const walletTransaction = await WalletService.creditFamilyResearchRefund({
                    userId: request.customerId,
                    researchRequestId: requestObjectId,
                    refundId: request.refund.refundId,
                    amount: refundAmount,
                    reason: request.refund.reason,
                    createdBy: adminObjectId,
                    session,
                });
                // 9. Update research refund status using the SAME MongoDB transaction.
                const updatedRequest = await FamilyResearchRequest.findOneAndUpdate({
                    _id: requestObjectId,
                    status: "CANCELLED",
                    "payment.status": "REFUND_PENDING",
                    "refund.status": "PENDING",
                    "refund.refundId": request.refund.refundId,
                    "refund.walletTransactionId": null,
                    resultMemberId: null,
                }, {
                    $set: {
                        "payment.status": "REFUNDED",
                        "refund.status": "SUCCESS",
                        "refund.walletTransactionId": walletTransaction._id,
                        "refund.processedBy": adminObjectId,
                        "refund.refundedAt": new Date(),
                        "refund.failureReason": null,
                    },
                }, {
                    new: true,
                    runValidators: true,
                    session,
                });
                if (!updatedRequest) {
                    // Throwing aborts the transaction. The wallet credit will also roll back.
                    throw new HttpError(409, "Research refund state changed before completion");
                }
                result = this.formatResponse(updatedRequest);
            });
        }
        finally {
            await session.endSession();
        }
        if (!result) {
            throw new HttpError(500, "Research refund could not be completed");
        }
        // Notification only AFTER the transaction commits.
        await FamilyResearchNotificationService.syncNotifications(requestId);
        return result;
    }
}
//# sourceMappingURL=family-research-refund.service.js.map