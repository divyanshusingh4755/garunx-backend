import mongoose, { Types } from "mongoose";
import { Booking } from "../models/booking.model.js";
import { Cart } from "../models/cart.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { BookingPaymentIncident } from "../models/booking-payment-incident.model.js";
import { verifyIncidentEvidence } from "./payment-incident-evidence.js";
import { AuditLogService } from "./audit-log.service.js";
import { HttpError } from "../utils/httpError.js";
import { OutboxService } from "./outbox.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { RedisCacheService } from "./redis-cache.service.js";
export async function recordGatewayRefund(id, actorId, reason, domain) {
    const incident = await BookingPaymentIncident.findById(id);
    if (!incident || (domain === "booking" ? !incident.bookingId : !incident.researchRequestId))
        throw new HttpError(404, "Payment incident not found");
    if (incident.status === "RESOLVED") {
        if (incident.resolution?.action !== "RECORD_GATEWAY_REFUND")
            throw new HttpError(409, "Incident resolved differently");
        return incident;
    }
    const evidence = await verifyIncidentEvidence(incident, "RECORD_GATEWAY_REFUND");
    const session = await mongoose.startSession();
    try {
        const result = await session.withTransaction(async () => {
            const record = await BookingPaymentIncident.findById(id).session(session);
            if (!record)
                throw new HttpError(404, "Payment incident not found");
            if (record.status === "RESOLVED") {
                if (record.resolution?.action !== "RECORD_GATEWAY_REFUND")
                    throw new HttpError(409, "Incident resolved differently");
                return record;
            }
            const now = new Date();
            // An already-applied capture belongs to the normal ledger/refund flow.
            // Recording a gateway refund of such a capture would bypass wallet accounting.
            if (record.bookingId) {
                const booking = await Booking.findById(record.bookingId).session(session);
                if (!booking || booking.payment.providerPaymentId === record.providerPaymentId)
                    throw new HttpError(409, "Applied payment or missing booking requires ledger review");
                if (booking.payment.providerOrderId !== record.providerOrderId &&
                    !booking.payment.previousProviderOrderIds?.includes(record.providerOrderId))
                    throw new HttpError(409, "Order not linked to booking");
                const remaining = await BookingPaymentIncident.exists({
                    bookingId: booking._id,
                    providerOrderId: record.providerOrderId,
                    status: "OPEN",
                    _id: { $ne: id },
                }).session(session);
                if (booking.payment.providerOrderId === record.providerOrderId &&
                    ["PENDING_PAYMENT", "EXPIRED", "CANCELLED"].includes(booking.status) &&
                    ["PENDING", "PROCESSING", "FAILED"].includes(booking.payment.status) &&
                    !(booking.payment.amountPaid ?? 0) &&
                    !remaining &&
                    evidence.onlyRefundedCapture &&
                    ["PAID", "EXPIRED", "TERMINATED"].includes(evidence.order.order_status)) {
                    const expired = booking.status === "PENDING_PAYMENT";
                    if (expired)
                        booking.status = "EXPIRED";
                    booking.payment.status = "FAILED";
                    booking.payment.failureReason = "Unapplied capture refunded by gateway";
                    booking.payment.reconciliationState = "CLOSED";
                    booking.payment.reconciliationCheckedAt = now;
                    booking.set("payment.nextReconciliationAt", undefined);
                    booking.set("paymentExpiresAt", undefined);
                    await booking.save({ session });
                    await Cart.updateOne({ _id: booking.cartId, activeBookingId: booking._id, status: "CHECKOUT_PENDING" }, {
                        $set: { status: "ACTIVE" },
                        $unset: {
                            activeBookingId: 1,
                            checkoutExpiresAt: 1,
                            checkedOutAt: 1,
                            convertedToBookingAt: 1,
                            checkoutRecoveryNextAt: 1,
                        },
                    }, { session });
                    if (expired && booking.userId)
                        await OutboxService.createEvent({
                            eventId: "PAYMENT.FAILED:" + booking._id + ":REFUNDED:" + id.slice(0, 16),
                            eventType: DOMAIN_EVENTS.PAYMENT_FAILED,
                            aggregateType: "BOOKING",
                            aggregateId: String(booking._id),
                            payload: {
                                bookingId: String(booking._id),
                                bookingReference: booking.bookingReference,
                                userId: String(booking.userId),
                                reason: "Unapplied payment returned by gateway",
                            },
                            session,
                        });
                }
                // Write the booking even when no state changes, to fence concurrent admin application of this capture.
                await Booking.updateOne({ _id: booking._id }, { $set: { "payment.reconciliationCheckedAt": now } }, { session });
            }
            else if (record.researchRequestId) {
                const request = await FamilyResearchRequest.findById(record.researchRequestId).session(session);
                if (!request || request.payment.providerPaymentId === record.providerPaymentId)
                    throw new HttpError(409, "Applied research capture requires ledger review");
                if (request.payment.orderId !== record.providerOrderId &&
                    !request.payment.previousOrderIds?.includes(record.providerOrderId))
                    throw new HttpError(409, "Order not linked to research request");
                const remaining = await BookingPaymentIncident.exists({
                    researchRequestId: request._id,
                    providerOrderId: record.providerOrderId,
                    status: "OPEN",
                    _id: { $ne: id },
                }).session(session);
                const close = request.payment.orderId === record.providerOrderId &&
                    ["PENDING", "FAILED"].includes(request.payment.status) &&
                    !remaining &&
                    evidence.onlyRefundedCapture &&
                    ["PAID", "EXPIRED", "TERMINATED"].includes(evidence.order.order_status);
                await FamilyResearchRequest.updateOne({ _id: request._id }, {
                    $set: {
                        "payment.reconciliationCheckedAt": now,
                        ...(close
                            ? {
                                "payment.reconciliationState": "CLOSED",
                                "payment.status": "FAILED",
                                "payment.paymentSessionId": null,
                            }
                            : {}),
                    },
                }, { session });
            }
            else
                throw new HttpError(409, "Incident has no payment owner");
            const resolved = await BookingPaymentIncident.findOneAndUpdate({ _id: id, status: "OPEN" }, {
                $set: {
                    status: "RESOLVED",
                    resolution: {
                        action: "RECORD_GATEWAY_REFUND",
                        actorId: new Types.ObjectId(actorId),
                        reason,
                        resolvedAt: now,
                        providerRefundIds: evidence.refundIds,
                    },
                },
            }, { session, new: true });
            if (!resolved)
                throw new HttpError(409, "Concurrent incident resolution");
            await AuditLogService.record({
                actorId,
                actorRole: "ADMIN",
                action: "finance.payment_incident.gateway_refund",
                resourceType: "payment_incident",
                resourceId: id,
                outcome: "SUCCESS",
            }, session);
            return resolved;
        });
        if (incident.bookingId)
            await Promise.allSettled([
                RedisCacheService.deleteByPattern(CacheKeys.bookingListPattern()),
                RedisCacheService.delete(CacheKeys.bookingDetail(String(incident.bookingId))),
                RedisCacheService.delete(CacheKeys.bookingInvoice(String(incident.bookingId))),
                RedisCacheService.delete(CacheKeys.bookingStats()),
            ]);
        return result;
    }
    finally {
        await session.endSession();
    }
}
//# sourceMappingURL=payment-incident-resolution.service.js.map