import crypto from "node:crypto";
import mongoose from "mongoose";
import { BookingPaymentIncident } from "../models/booking-payment-incident.model.js";
import { captureId, terminalWithoutCapture, verifyIncidentEvidence, } from "./payment-incident-evidence.js";
import { AuditLogService } from "./audit-log.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { withResearchEmailEvent } from "./family-research-email-outbox.service.js";
import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { FamilyResearchRequest, } from "../models/family-research-request.model.js";
import { CashfreeService } from "./cashfree.service.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";
import { Role } from "../types/rbac.js";
import { HttpError } from "../utils/httpError.js";
import { FamilyResearchNotificationService } from "./family-research-notification.service.js";
export class FamilyResearchPaymentService {
    static ORDER_PREFIX = "FR_";
    // Identify research payment orders
    static isResearchOrder(orderId) {
        return /^FR_[a-f0-9]{24}(?:_[2-5])?$/.test(orderId);
    }
    static hasVerifiedPayment(request) {
        return (["PAID", "REFUND_PENDING", "REFUNDED", "REFUND_FAILED"].includes(request.payment.status) &&
            Boolean(request.payment.orderId) &&
            Boolean(request.payment.providerPaymentId) &&
            Boolean(request.payment.paidAt));
    }
    // Generate deterministic order ID
    static generateOrderId(requestId, version = 1) {
        return `${this.ORDER_PREFIX}${requestId}${version > 1 ? "_" + version : ""}`;
    }
    // Validate amount
    static amountsMatch(expected, received) {
        if (typeof received !== "number" && typeof received !== "string") {
            return false;
        }
        if (typeof received === "string" && !received.trim()) {
            return false;
        }
        const actual = Number(received);
        return Number.isFinite(actual) && actual > 0 && Math.abs(expected - actual) < 0.000001;
    }
    // Validate customer access
    static async getCustomerRequest(requestId, customerId) {
        if (!Types.ObjectId.isValid(requestId)) {
            throw new HttpError(400, "Invalid research request ID");
        }
        if (!Types.ObjectId.isValid(customerId)) {
            throw new HttpError(401, "Unauthorized");
        }
        const request = await FamilyResearchRequest.findOne({
            _id: new Types.ObjectId(requestId),
            customerId: new Types.ObjectId(customerId),
        });
        if (!request) {
            throw new HttpError(404, "Research request not found");
        }
        return request;
    }
    // Validate Cashfree order details
    static validateOrder(request, order) {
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
    static async findCashfreeOrder(orderId) {
        try {
            return await CashfreeService.getOrder(orderId);
        }
        catch (error) {
            const statusCode = error?.statusCode;
            if (statusCode === 404) {
                return null;
            }
            throw error;
        }
    }
    // Create or reuse payment order
    static async createPaymentOrder(requestId, customerId) {
        let request = await this.getCustomerRequest(requestId, customerId);
        if (request.status !== "PENDING_PAYMENT" ||
            !["PENDING", "FAILED"].includes(request.payment.status)) {
            throw new HttpError(409, "Research request is not eligible for payment");
        }
        // Verify that the customer still has access to the original family tree.
        const access = await resolveCustomerFamilyTreeAccess(customerId).catch((error) => {
            if (error instanceof Error &&
                (error.message === "Verified active account required" ||
                    error.message.includes("Not authorized"))) {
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
        // An existing order must be reconciled before replacing its checkout session.
        if (request.payment.orderId) {
            await this.syncPayment(request.payment.orderId);
            request = await this.getCustomerRequest(requestId, customerId);
            if (this.hasVerifiedPayment(request))
                return this.getPaymentStatus(requestId, customerId);
            if (request.payment.reconciliationState === "REVIEW_REQUIRED")
                throw new HttpError(409, "Research payment requires finance review");
        }
        // Reserve the order ID in MongoDB BEFORE calling Cashfree.
        const oldOrderId = request.payment.orderId;
        const replacing = Boolean(oldOrderId && request.payment.reconciliationState === "CLOSED");
        const version = (request.payment.orderVersion ?? 1) + Number(replacing);
        if (version > 5)
            throw new HttpError(409, "Payment retry limit reached; contact support");
        const orderId = replacing || !oldOrderId ? this.generateOrderId(request._id.toString(), version) : oldOrderId;
        const reservedRequest = await FamilyResearchRequest.findOneAndUpdate({
            _id: request._id,
            customerId: request.customerId,
            status: "PENDING_PAYMENT",
            "payment.status": { $in: ["PENDING", "FAILED"] },
            "payment.orderId": oldOrderId ?? null,
            "payment.reconciliationState": replacing
                ? "CLOSED"
                : { $nin: ["CLOSED", "REVIEW_REQUIRED"] },
        }, {
            $set: {
                "payment.orderId": orderId,
                "payment.status": "PENDING",
                "payment.orderVersion": version,
                "payment.reconciliationState": "WAITING",
                "payment.nextReconciliationAt": new Date(Date.now() + 300_000),
                ...(replacing ? { "payment.paymentSessionId": null } : {}),
            },
            ...(replacing ? { $addToSet: { "payment.previousOrderIds": oldOrderId } } : {}),
        }, {
            new: true,
            runValidators: true,
        });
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
            }
            catch (error) {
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
            throw new HttpError(409, "Payment order closed. Retry the same research request to obtain a new payment session.");
        }
        if (order.order_status !== "ACTIVE") {
            throw new HttpError(409, "Payment order is not currently available. " + "Please retry after payment reconciliation.");
        }
        if (typeof order.payment_session_id !== "string" || !order.payment_session_id) {
            throw new HttpError(502, "Cashfree payment session is unavailable");
        }
        // Do not overwrite a payment already confirmed by the webhook.
        const updatedRequest = await FamilyResearchRequest.findOneAndUpdate({
            _id: request._id,
            status: "PENDING_PAYMENT",
            "payment.orderId": orderId,
            "payment.status": "PENDING",
            "payment.reconciliationState": { $ne: "REVIEW_REQUIRED" },
        }, {
            $set: {
                "payment.paymentSessionId": order.payment_session_id,
            },
        }, {
            new: true,
        });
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
    static async syncPayment(orderId, resolution) {
        if (!this.isResearchOrder(orderId)) {
            throw new HttpError(400, "Invalid research payment order ID");
        }
        const request = await FamilyResearchRequest.findOne({
            $or: [{ "payment.orderId": orderId }, { "payment.previousOrderIds": orderId }],
        });
        if (!request)
            throw new HttpError(404, "Research payment order not found");
        const current = request.payment.orderId === orderId;
        const order = await this.findCashfreeOrder(orderId);
        if (!order)
            return { confirmed: this.hasVerifiedPayment(request), cashfreeOrderStatus: "NOT_CREATED" };
        if (order.order_id !== orderId)
            throw new HttpError(409, "Cashfree order ID mismatch");
        const attempts = await CashfreeService.listOrderPayments(orderId);
        for (const attempt of attempts)
            captureId(orderId, attempt);
        const captures = attempts.filter((p) => p.payment_status === "SUCCESS" && p.is_captured !== false);
        const fresh = [];
        for (const capture of captures) {
            const key = this.incidentKey(orderId, String(capture.cf_payment_id));
            if (await BookingPaymentIncident.exists({ _id: key, status: "RESOLVED" }))
                continue;
            if (current &&
                String(capture.cf_payment_id) === request.payment.providerPaymentId &&
                this.hasVerifiedPayment(request))
                continue;
            fresh.push(capture);
        }
        if (!fresh.length) {
            if (current &&
                !this.hasVerifiedPayment(request) &&
                request.payment.reconciliationState !== "REVIEW_REQUIRED" &&
                terminalWithoutCapture(order.order_status, attempts)) {
                await FamilyResearchRequest.updateOne({
                    _id: request._id,
                    "payment.orderId": orderId,
                    "payment.status": { $in: ["PENDING", "FAILED"] },
                    "payment.reconciliationState": { $nin: ["REVIEW_REQUIRED", "CLOSED"] },
                }, {
                    $set: {
                        "payment.status": "FAILED",
                        "payment.reconciliationState": "CLOSED",
                        "payment.paymentSessionId": null,
                    },
                });
            }
            if (this.hasVerifiedPayment(request))
                await FamilyResearchNotificationService.syncNotifications(String(request._id));
            return {
                confirmed: this.hasVerifiedPayment(request),
                cashfreeOrderStatus: order.order_status,
            };
        }
        const payment = fresh[0];
        const invalid = !this.amountsMatch(request.amount, payment.payment_amount) ||
            payment.payment_currency !== request.currency ||
            !this.amountsMatch(request.amount, order.order_amount) ||
            order.order_currency !== request.currency;
        if (resolution &&
            (!current ||
                request.status !== "PENDING_PAYMENT" ||
                fresh.length !== 1 ||
                invalid ||
                this.incidentKey(orderId, String(payment.cf_payment_id)) !== resolution.id ||
                (await BookingPaymentIncident.exists({
                    researchRequestId: request._id,
                    providerOrderId: orderId,
                    status: "OPEN",
                    _id: { $ne: resolution.id },
                }))))
            throw new HttpError(409, "Research capture cannot safely be applied");
        if (!current ||
            this.hasVerifiedPayment(request) ||
            fresh.length !== 1 ||
            invalid ||
            (request.payment.reconciliationState === "REVIEW_REQUIRED" && !resolution)) {
            for (const capture of fresh)
                await this.recordIncident(request, orderId, capture, !current
                    ? "SUPERSEDED_ORDER"
                    : this.hasVerifiedPayment(request) || fresh.length > 1
                        ? "DUPLICATE_CAPTURE"
                        : invalid
                            ? "AMOUNT_MISMATCH"
                            : "CART_STATE_CONFLICT");
            return {
                confirmed: this.hasVerifiedPayment(request),
                cashfreeOrderStatus: "REVIEW_REQUIRED",
            };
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
            "payment.reconciliationState": "CLOSED",
        };
        // CASE 1:
        // Normal successful payment.
        const normalPayment = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_PAYMENT_CONFIRMED, async (session) => {
            if (resolution) {
                const incident = await BookingPaymentIncident.findOne({
                    _id: resolution.id,
                    status: "OPEN",
                    researchRequestId: request._id,
                    providerOrderId: orderId,
                    providerPaymentId,
                }).session(session);
                if (!incident)
                    throw new HttpError(409, "Research incident no longer open");
                if (await BookingPaymentIncident.exists({
                    researchRequestId: request._id,
                    providerOrderId: orderId,
                    status: "OPEN",
                    _id: { $ne: resolution.id },
                }).session(session))
                    throw new HttpError(409, "Another research capture requires review");
            }
            const result = await FamilyResearchRequest.updateOne({
                _id: request._id,
                status: "PENDING_PAYMENT",
                "payment.orderId": orderId,
                "payment.status": {
                    $in: ["PENDING", "FAILED"],
                },
                "payment.providerPaymentId": null,
                "payment.reconciliationState": resolution
                    ? "REVIEW_REQUIRED"
                    : { $ne: "REVIEW_REQUIRED" },
                refund: null,
            }, {
                $set: {
                    ...paymentFields,
                    status: "IN_PROGRESS",
                    "payment.status": "PAID",
                },
            }, {
                runValidators: true,
                session,
            }).exec();
            if (resolution) {
                if (result.modifiedCount !== 1)
                    throw new HttpError(409, "Research payment changed during review");
                const resolved = await BookingPaymentIncident.updateOne({ _id: resolution.id, status: "OPEN" }, {
                    $set: {
                        status: "RESOLVED",
                        resolution: {
                            action: "APPLY_PAYMENT",
                            actorId: new Types.ObjectId(resolution.actorId),
                            reason: resolution.reason,
                            resolvedAt: new Date(),
                        },
                    },
                }, { session });
                if (!resolved.modifiedCount)
                    throw new HttpError(409, "Incident changed during resolution");
                await AuditLogService.record({
                    actorId: resolution.actorId,
                    actorRole: "ADMIN",
                    action: "finance.research_incident.apply",
                    resourceType: "payment_incident",
                    resourceId: resolution.id,
                    outcome: "SUCCESS",
                }, session);
            }
            return result;
        }, (result) => (result.modifiedCount === 1 ? request._id.toString() : null));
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
        if (latest.status === "CANCELLED" &&
            ["PENDING", "FAILED"].includes(latest.payment.status) &&
            latest.payment.orderId === orderId &&
            !latest.payment.providerPaymentId &&
            !latest.refund &&
            !latest.resultMemberId &&
            latest.cancelledBy &&
            latest.cancelledAt) {
            const refundId = `FR_REF_${latest._id.toString()}`;
            const reason = latest.cancellationReason || "Payment received after research cancellation";
            const latePayment = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_REFUND_PENDING, (session) => FamilyResearchRequest.updateOne({
                _id: latest._id,
                status: "CANCELLED",
                "payment.orderId": orderId,
                "payment.status": {
                    $in: ["PENDING", "FAILED"],
                },
                "payment.providerPaymentId": null,
                "payment.reconciliationState": { $ne: "REVIEW_REQUIRED" },
                refund: null,
                resultMemberId: null,
            }, {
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
            }, {
                runValidators: true,
                session,
            }).exec(), (result) => (result.modifiedCount === 1 ? latest._id.toString() : null));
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
        if (finalRequest &&
            this.hasVerifiedPayment(finalRequest) &&
            finalRequest.payment.orderId === orderId &&
            finalRequest.payment.providerPaymentId === providerPaymentId) {
            await FamilyResearchNotificationService.syncNotifications(finalRequest._id.toString());
            return {
                confirmed: true,
                cashfreeOrderStatus: "PAID",
            };
        }
        // Never silently discard a successful payment.
        await this.recordIncident(request, orderId, payment, "LATE_PAYMENT");
        return { confirmed: false, cashfreeOrderStatus: "REVIEW_REQUIRED" };
    }
    static async applyPaymentIncident(id, actorId, reason) {
        const record = await BookingPaymentIncident.findById(id);
        if (!record?.researchRequestId)
            throw new HttpError(404, "Research payment incident not found");
        if (record.status === "RESOLVED") {
            if (record.resolution?.action !== "APPLY_PAYMENT")
                throw new HttpError(409, "Incident already resolved differently");
            return record;
        }
        await verifyIncidentEvidence(record, "APPLY_PAYMENT");
        const result = await this.syncPayment(record.providerOrderId, { id, actorId, reason });
        if (!result.confirmed)
            throw new HttpError(409, "Research payment could not safely be applied");
        return BookingPaymentIncident.findById(id);
    }
    static incidentKey(orderId, paymentId) {
        return crypto
            .createHash("sha256")
            .update(orderId + ":" + paymentId)
            .digest("hex");
    }
    static async recordIncident(request, orderId, payment, reason) {
        const id = this.incidentKey(orderId, captureId(orderId, payment));
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const incident = await BookingPaymentIncident.findOneAndUpdate({ _id: id }, {
                    $setOnInsert: {
                        researchRequestId: request._id,
                        providerOrderId: orderId,
                        providerPaymentId: String(payment.cf_payment_id),
                        amount: Number(payment.payment_amount),
                        currency: payment.payment_currency,
                        reason,
                        firstSeenAt: new Date(),
                        status: "OPEN",
                    },
                    $set: { lastSeenAt: new Date() },
                }, { upsert: true, new: true, session, runValidators: true });
                if (incident?.status === "OPEN")
                    await FamilyResearchRequest.updateOne({
                        _id: request._id,
                        "payment.orderId": orderId,
                        "payment.status": { $in: ["PENDING", "FAILED"] },
                    }, {
                        $set: {
                            "payment.reconciliationState": "REVIEW_REQUIRED",
                            "payment.paymentSessionId": null,
                        },
                    }, { session });
            });
        }
        finally {
            await session.endSession();
        }
    }
    static async reconcilePendingPayments() {
        const now = new Date();
        // Recent paid/cancelled and old-order attempts remain visible to polling;
        // webhook reconciliation has no age limit.
        const candidates = await FamilyResearchRequest.find({
            "payment.orderId": { $type: "string" },
            $and: [
                {
                    $or: [
                        { "payment.nextReconciliationAt": { $exists: false } },
                        { "payment.nextReconciliationAt": { $lte: now } },
                    ],
                },
                {
                    $or: [
                        { status: "PENDING_PAYMENT" },
                        { updatedAt: { $gte: new Date(+now - 30 * 86400000) } },
                    ],
                },
            ],
        })
            .select("_id payment.orderId payment.previousOrderIds")
            .sort({ "payment.nextReconciliationAt": 1, _id: 1 })
            .limit(12)
            .lean();
        let processed = 0, failed = 0;
        for (const candidate of candidates) {
            try {
                // Older IDs are retained so late captures cannot disappear after a retry.
                for (const orderId of [
                    candidate.payment.orderId,
                    ...(candidate.payment.previousOrderIds ?? []),
                ])
                    if (orderId)
                        await this.syncPayment(orderId);
                processed++;
            }
            catch {
                failed++;
            }
            finally {
                await FamilyResearchRequest.updateOne({ _id: candidate._id, "payment.orderId": candidate.payment.orderId ?? null }, {
                    $set: {
                        "payment.reconciliationCheckedAt": now,
                        "payment.nextReconciliationAt": new Date(Date.now() + 300000),
                    },
                }, { timestamps: false });
            }
        }
        return { processed, failed };
    }
    // Customer payment status
    static async getPaymentStatus(requestId, customerId) {
        let request = await this.getCustomerRequest(requestId, customerId);
        let cashfreeOrderStatus = null;
        const requiresReconciliation = request.payment.orderId &&
            !request.payment.providerPaymentId &&
            ["PENDING", "FAILED"].includes(request.payment.status) &&
            ["PENDING_PAYMENT", "CANCELLED"].includes(request.status);
        if (requiresReconciliation && request.payment.orderId) {
            const result = await this.syncPayment(request.payment.orderId);
            cashfreeOrderStatus = result.cashfreeOrderStatus;
            request = await this.getCustomerRequest(requestId, customerId);
        }
        else if (this.hasVerifiedPayment(request)) {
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
            reconciliationState: request.payment.reconciliationState ?? null,
            canRetry: request.status === "PENDING_PAYMENT" &&
                request.payment.reconciliationState === "CLOSED" &&
                (request.payment.orderVersion ?? 1) < 5,
        };
    }
}
//# sourceMappingURL=family-research-payment.service.js.map