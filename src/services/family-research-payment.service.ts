import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { withResearchEmailEvent } from "./family-research-email-outbox.service.js";
import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { FamilyResearchRequest, type IFamilyResearchRequest } from "../models/family-research-request.model.js";
import { CashfreeService } from "./cashfree.service.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";
import { Role } from "../types/rbac.js";
import { HttpError } from "../utils/httpError.js";
import { FamilyResearchNotificationService } from "./family-research-notification.service.js";

export class FamilyResearchPaymentService {
    private static readonly ORDER_PREFIX = "FR_";

    // Identify research payment orders
    static isResearchOrder(orderId: string): boolean {
        return /^FR_[a-f0-9]{24}$/.test(orderId);
    }

    private static hasVerifiedPayment(request: IFamilyResearchRequest): boolean {
        return (["PAID", "REFUND_PENDING", "REFUNDED", "REFUND_FAILED"].includes(request.payment.status) && Boolean(request.payment.orderId) && Boolean(request.payment.providerPaymentId) && Boolean(request.payment.paidAt));
    }

    // Generate deterministic order ID
    private static generateOrderId(requestId: string): string {
        return `${this.ORDER_PREFIX}${requestId}`;
    }

    // Validate amount
    private static amountsMatch(expected: number, received: unknown): boolean {
        if (typeof received !== "number" && typeof received !== "string") {
            return false;
        }

        if (typeof received === "string" && !received.trim()) {
            return false;
        }

        const actual = Number(received);

        return (Number.isFinite(actual) && actual > 0 && Math.abs(expected - actual) < 0.000001);
    }

    // Validate customer access
    private static async getCustomerRequest(requestId: string, customerId: string) {
        if (!Types.ObjectId.isValid(requestId)) {
            throw new HttpError(400, "Invalid research request ID");
        }

        if (!Types.ObjectId.isValid(customerId)) {
            throw new HttpError(401, "Unauthorized");
        }

        const request = await FamilyResearchRequest.findOne({ _id: new Types.ObjectId(requestId), customerId: new Types.ObjectId(customerId) });
        if (!request) {
            throw new HttpError(404, "Research request not found");
        }

        return request;
    }

    // Validate Cashfree order details
    private static validateOrder(
        request: IFamilyResearchRequest,
        order: {
            order_id?: string;
            order_amount?: number | string;
            order_currency?: string;
        },
    ): void {

        if (order.order_id !== request.payment.orderId) {
            throw new HttpError(409, "Cashfree order ID mismatch");
        }

        if (!this.amountsMatch(request.amount, order.order_amount)) {
            throw new HttpError(409, "Cashfree order amount mismatch");
        }

        if (order.order_currency !== request.currency) {
            throw new HttpError(409, "Cashfree order currency mismatch");
        }
    }

    // Fetch existing Cashfree order
    private static async findCashfreeOrder(orderId: string) {
        try {
            return await CashfreeService.getOrder(orderId);
        } catch (error: unknown) {
            const statusCode = (error as { statusCode?: number })?.statusCode;
            if (statusCode === 404) {
                return null;
            }

            throw error;
        }
    }

    // Create or reuse payment order
    static async createPaymentOrder(requestId: string, customerId: string) {
        let request = await this.getCustomerRequest(requestId, customerId);
        if (request.status !== "PENDING_PAYMENT" || !["PENDING", "FAILED"].includes(request.payment.status)) {
            throw new HttpError(409, "Research request is not eligible for payment");
        }

        // Verify that the customer still has access to the original family tree.
        const access = await resolveCustomerFamilyTreeAccess(customerId).catch((error: unknown) => {
            if (error instanceof Error && (error.message === "Verified active account required" || error.message.includes("Not authorized"))
            ) {
                throw new HttpError(403, error.message);
            }

            throw error;
        });

        if (!access.hasFamilyTree || access.ownerId !== request.treeOwnerId.toString()) {
            throw new HttpError(403, "Family tree access is no longer available");
        }

        // Fetch customer details.
        const customer = await User.findOne({
            _id: new Types.ObjectId(customerId),
            role: Role.USER,
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id fullName email phoneNumber")
            .lean();

        if (!customer) {
            throw new HttpError(403, "Active customer account required");
        }

        const customerPhone = customer.phoneNumber?.trim();
        if (!customerPhone) {
            throw new HttpError(400, "Customer phone number is required for payment");
        }

        // Reserve the order ID in MongoDB BEFORE calling Cashfree.
        const orderId = this.generateOrderId(request._id.toString());
        const reservedRequest = await FamilyResearchRequest.findOneAndUpdate(
            {
                _id: request._id,
                customerId: request.customerId,
                status: "PENDING_PAYMENT",
                "payment.status": { $in: ["PENDING", "FAILED"] },
                $or: [
                    { "payment.orderId": null },
                    { "payment.orderId": orderId },
                ],
            },
            {
                $set: {
                    "payment.orderId": orderId,
                    "payment.status": "PENDING",
                },
            },
            {
                new: true,
                runValidators: true,
            },
        );

        if (!reservedRequest) {
            throw new HttpError(409, "Research request is no longer eligible for payment");
        }

        request = reservedRequest;

        // Reuse an existing Cashfree order.
        let order = await this.findCashfreeOrder(orderId);

        // Create order only when it does not exist.
        if (!order) {
            try {
                order = await CashfreeService.createOrder({
                    orderId,
                    amount: request.amount,
                    customerName: customer.fullName?.trim() || "Customer",
                    customerEmail: customer.email?.trim() || "",
                    customerPhone,
                    userId: customerId,
                });

            } catch (error: unknown) {
                // The gateway may have created the order even if our request failed or timed out.
                const recoveredOrder = await this.findCashfreeOrder(orderId);
                if (!recoveredOrder) {
                    throw error;
                }

                order = recoveredOrder;
            }
        }

        this.validateOrder(request, order);

        // Payment may already have been completed.
        if (order.order_status === "PAID") {
            await this.syncPayment(orderId);
            return this.getPaymentStatus(requestId, customerId);
        }

        // Only active orders can be used for checkout.
        if (["EXPIRED", "TERMINATED"].includes(order.order_status)) {
            const confirmation = await this.syncPayment(orderId);
            if (confirmation.confirmed) {
                return this.getPaymentStatus(requestId, customerId);
            }

            throw new HttpError(409, "Payment order has expired or been closed. " + "Please contact support to cancel this unpaid " + "request before creating a new research request.");
        }

        if (order.order_status !== "ACTIVE") {
            throw new HttpError(409, "Payment order is not currently available. " + "Please retry after payment reconciliation.");
        }

        if (typeof order.payment_session_id !== "string" || !order.payment_session_id) {
            throw new HttpError(502, "Cashfree payment session is unavailable");
        }

        // Do not overwrite a payment already confirmed by the webhook.
        const updatedRequest = await FamilyResearchRequest.findOneAndUpdate(
            {
                _id: request._id,
                status: "PENDING_PAYMENT",
                "payment.orderId": orderId,
                "payment.status": "PENDING",
            },
            {
                $set: {
                    "payment.paymentSessionId": order.payment_session_id,
                },
            },
            {
                new: true,
            },
        );

        if (!updatedRequest) {
            return this.getPaymentStatus(requestId, customerId);
        }

        return {
            requestId: request._id,
            orderId,
            paymentSessionId: order.payment_session_id,
            amount: request.amount,
            currency: request.currency,
            status: updatedRequest.status,
            paymentStatus: updatedRequest.payment.status,
            cashfreeOrderStatus: order.order_status,
            paymentExpiresAt: order.order_expiry_time ?? null,
        };
    }

    // Verify and synchronize successful payment
    static async syncPayment(orderId: string) {
        if (!this.isResearchOrder(orderId)) {
            throw new HttpError(400, "Invalid research payment order ID");
        }

        const request = await FamilyResearchRequest.findOne({ "payment.orderId": orderId, });
        if (!request) {
            throw new HttpError(404, "Research payment order not found");
        }

        // Already verified and processed.
        if (this.hasVerifiedPayment(request)) {
            await FamilyResearchNotificationService.syncNotifications(request._id.toString());
            return {
                confirmed: true,
                cashfreeOrderStatus: "PAID",
            };
        }

        // Verify order directly with Cashfree.
        const order = await this.findCashfreeOrder(orderId);
        if (!order) {
            return {
                confirmed: false,
                cashfreeOrderStatus: "NOT_CREATED",
            };
        }

        this.validateOrder(request, order);

        // Check actual successful payment even if the order was terminated or expired.
        const payment = await CashfreeService.getSuccessfulPaymentForOrder(orderId);
        if (!payment) {
            return {
                confirmed: false,
                cashfreeOrderStatus: order.order_status,
            };
        }

        if (payment.order_id !== orderId || payment.payment_status !== "SUCCESS" || !payment.cf_payment_id || payment.is_captured === false) {
            throw new HttpError(409, "Invalid successful payment details");
        }

        if (!this.amountsMatch(request.amount, payment.payment_amount)) {
            throw new HttpError(409, "Research payment amount mismatch");
        }

        if (payment.payment_currency && payment.payment_currency !== request.currency) {
            throw new HttpError(409, "Research payment currency mismatch");
        }

        const providerPaymentId = String(payment.cf_payment_id);
        const rawPaidAt = payment.payment_completion_time ?? payment.payment_time;
        const parsedPaidAt = rawPaidAt ? new Date(rawPaidAt) : new Date();
        const paidAt = Number.isNaN(parsedPaidAt.getTime()) ? new Date() : parsedPaidAt;
        const paymentFields = {
            "payment.providerPaymentId": providerPaymentId,
            "payment.paymentMethod": payment.payment_group ?? null,
            "payment.paidAt": paidAt,
            "payment.paymentSessionId": null,
        };

        // CASE 1:
        // Normal successful payment.
        const normalPayment = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_PAYMENT_CONFIRMED, session => FamilyResearchRequest.updateOne(
            {
                _id: request._id,
                status: "PENDING_PAYMENT",
                "payment.orderId": orderId,
                "payment.status": {
                    $in: ["PENDING", "FAILED"],
                },
                "payment.providerPaymentId": null,
                refund: null,
            },
            {
                $set: {
                    ...paymentFields,
                    status: "IN_PROGRESS",
                    "payment.status": "PAID",
                },
            },
            {
                runValidators: true,
                session,
            },
        ).exec(), result => result.modifiedCount === 1 ? request._id.toString() : null);

        if (normalPayment.modifiedCount === 1) {
            await FamilyResearchNotificationService.syncNotifications(request._id.toString());
            return {
                confirmed: true,
                cashfreeOrderStatus: "PAID",
            };
        }

        // CASE 2:
        // Payment succeeded after cancellation.
        const latest = await FamilyResearchRequest.findById(request._id);
        if (!latest) {
            throw new HttpError(404, "Research request not found");
        }

        if (latest.status === "CANCELLED" && ["PENDING", "FAILED"].includes(latest.payment.status) &&
            latest.payment.orderId === orderId && !latest.payment.providerPaymentId &&
            !latest.refund && !latest.resultMemberId &&
            latest.cancelledBy && latest.cancelledAt
        ) {

            const refundId = `FR_REF_${latest._id.toString()}`;
            const reason = latest.cancellationReason || "Payment received after research cancellation";
            const latePayment = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_REFUND_PENDING, session => FamilyResearchRequest.updateOne(
                {
                    _id: latest._id,
                    status: "CANCELLED",
                    "payment.orderId": orderId,
                    "payment.status": {
                        $in: ["PENDING", "FAILED"],
                    },
                    "payment.providerPaymentId": null,
                    refund: null,
                    resultMemberId: null,
                },
                {
                    $set: {
                        ...paymentFields,
                        "payment.status": "REFUND_PENDING",
                        refund: {
                            refundId,
                            amount: latest.amount,
                            status: "PENDING",
                            reason,
                            initiatedBy: latest.cancelledBy,
                            initiatedAt: new Date(),
                            processedBy: null,
                            walletTransactionId: null,
                            refundedAt: null,
                            failureReason: null,
                        },
                    },
                },
                {
                    runValidators: true,
                    session,
                },
            ).exec(), result => result.modifiedCount === 1 ? latest._id.toString() : null);

            if (latePayment.modifiedCount === 1) {
                await FamilyResearchNotificationService.syncNotifications(latest._id.toString());
                return {
                    confirmed: true,
                    cashfreeOrderStatus: "PAID",
                };
            }
        }

        // CASE 3:
        // Another webhook or polling request has already processed the same payment.
        const finalRequest = await FamilyResearchRequest.findById(request._id);
        if (
            finalRequest && this.hasVerifiedPayment(finalRequest) &&
            finalRequest.payment.orderId === orderId &&
            finalRequest.payment.providerPaymentId === providerPaymentId
        ) {

            await FamilyResearchNotificationService.syncNotifications(finalRequest._id.toString());
            return {
                confirmed: true,
                cashfreeOrderStatus: "PAID",
            };
        }

        // Never silently discard a successful payment.
        throw new HttpError(409, "Successful payment requires reconciliation");
    }

    // Customer payment status
    static async getPaymentStatus(requestId: string, customerId: string) {
        let request = await this.getCustomerRequest(requestId, customerId);
        let cashfreeOrderStatus: string | null = null;

        const requiresReconciliation = request.payment.orderId && !request.payment.providerPaymentId && ["PENDING", "FAILED"].includes(request.payment.status) && ["PENDING_PAYMENT", "CANCELLED"].includes(request.status);
        if (requiresReconciliation && request.payment.orderId) {
            const result = await this.syncPayment(request.payment.orderId);
            cashfreeOrderStatus = result.cashfreeOrderStatus;
            request = await this.getCustomerRequest(requestId, customerId);
        } else if (
            this.hasVerifiedPayment(request)
        ) {
            cashfreeOrderStatus = "PAID";
        }

        return {
            requestId: request._id,
            orderId: request.payment.orderId ?? null,
            status: request.status,
            paymentStatus: request.payment.status,
            amount: request.amount,
            currency: request.currency,
            providerPaymentId: request.payment.providerPaymentId ?? null,
            paymentMethod: request.payment.paymentMethod ?? null,
            paidAt: request.payment.paidAt ?? null,
            cashfreeOrderStatus,
            isPaid: request.payment.status === "PAID",
            paymentReceived: this.hasVerifiedPayment(request),
        };
    }
}