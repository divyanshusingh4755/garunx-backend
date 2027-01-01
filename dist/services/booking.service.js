import { captureId, terminalWithoutCapture } from "./payment-incident-evidence.js";
import { BookingResolution } from "../models/booking-resolution.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { verifyIncidentEvidence } from "./payment-incident-evidence.js";
import { bookingPolicy, cappedDeadline, overlapRange, activeHandover, remainingRefundPaise, canArrive, } from "./booking-lifecycle.policy.js";
import { isOtpTestMode } from "../utils/otpTestMode.js";
import { bookingOtpCode, otpRecipientHash } from "./booking-otp.service.js";
import { AuditLogService } from "./audit-log.service.js";
import { indianLeaveDateRange, indianBookingDayRange, bookingRangeForLeaveLabel, } from "../utils/coordinatorBookingDate.js";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { CashfreeService } from "./cashfree.service.js";
import { BookingPaymentIncident } from "../models/booking-payment-incident.model.js";
import { canConfirmPayment, isUnpaid, sameAmount, reconcileDecision, PAYMENT_RECHECK_MS, PAYMENT_RECONCILIATION_MS, ORDER_CREATION_GRACE_MS, } from "./payment-reconciliation.policy.js";
import { Booking, } from "../models/booking.model.js";
import mongoose, { Types } from "mongoose";
import { Cart } from "../models/cart.model.js";
import { Coupon } from "../models/coupon.model.js";
import { ReferralRewardService } from "./referralreward.service.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { User } from "../models/user.model.js";
import { ChatConversationService } from "./chatconversation.service.js";
import { Role } from "../types/rbac.js";
import { OutboxService } from "./outbox.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { CACHE_TTL_SECONDS } from "../cache/constants.js";
import { HttpError } from "../utils/httpError.js";
import { CoordinatorSelectionConfigService } from "./coordinator-selection-config.service.js";
import { WalletService } from "./wallet.service.js";
import { FamilyResearchPaymentService } from "./family-research-payment.service.js";
import { escapeCsv } from "../utils/csv.js";
const USER_REASSIGNMENT_CUTOFF_MS = 2 * 60 * 60 * 1000; // 2 hours
// User can manually send at most three coordinator requests in each replacement-selection flow.
const MAX_REASSIGNMENT_USER_REQUESTS = 3;
const MAX_RESCHEDULE_USER_REQUESTS = 3;
const MAX_REASSIGNMENT_COORDINATOR_REQUESTS = 3;
// After USER reassignment manual requests are exhausted (or the selection window expires), the system may try up to three automatic replacement coordinators, one at a time.
const MAX_REASSIGNMENT_AUTO_ATTEMPTS = 3;
const BOOKING_OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_RESENDS = 5;
const MAX_OTP_VERIFICATION_ATTEMPTS = 5;
const STATUS_TRANSITIONS = {
    PENDING_PAYMENT: ["CONFIRMED", "CANCELLED", "EXPIRED"],
    CONFIRMED: ["ASSIGNMENT_PENDING", "CANCELLED"],
    ASSIGNMENT_PENDING: ["CONFIRMED", "ASSIGNED", "CANCELLED"],
    ASSIGNED: ["ASSIGNMENT_PENDING", "IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["COMPLETED"],
    COMPLETED: [],
    CANCELLED: [],
    EXPIRED: ["PENDING_PAYMENT", "CANCELLED"],
};
export class BookingService {
    static buildBookingSearchFilter(searchTerm) {
        const normalizedSearchTerm = searchTerm?.trim() ?? "";
        if (!normalizedSearchTerm) {
            return null;
        }
        if (normalizedSearchTerm.length > 100) {
            throw new Error("Search term cannot exceed 100 characters");
        }
        const regex = new RegExp(escapeRegex(normalizedSearchTerm), "i");
        const searchFields = [
            // Booking information
            "bookingReference",
            // Customer information
            "customerDetails.name",
            "customerDetails.email",
            "customerDetails.phone",
            // Individual service bookings
            "entries.serviceConfiguration.serviceSnapshot.name",
            "entries.serviceConfiguration.serviceSnapshot.serviceReference",
            "entries.serviceConfiguration.tier.name",
            "entries.serviceConfiguration.location.name",
            // Package bookings
            "entries.packageConfiguration.packageSnapshot.name",
            "entries.packageConfiguration.packageSnapshot.packageReference",
            // Services selected within a package
            "entries.packageConfiguration.selectedServices.serviceSnapshot.name",
            "entries.packageConfiguration.selectedServices.serviceSnapshot.serviceReference",
            "entries.packageConfiguration.selectedServices.tier.name",
            "entries.packageConfiguration.selectedServices.location.name",
            // Add-on services within a package
            "entries.packageConfiguration.addonServices.serviceSnapshot.name",
            "entries.packageConfiguration.addonServices.serviceSnapshot.serviceReference",
            "entries.packageConfiguration.addonServices.tier.name",
            "entries.packageConfiguration.addonServices.location.name",
        ];
        const searchConditions = searchFields.map((field) => ({
            [field]: regex,
        }));
        // Support exact MongoDB Booking ID search.
        if (/^[a-fA-F0-9]{24}$/.test(normalizedSearchTerm)) {
            searchConditions.push({
                _id: new Types.ObjectId(normalizedSearchTerm),
            });
        }
        return {
            $or: searchConditions,
        };
    }
    static getReassignmentManualRequestLimit(requestedByRole) {
        return requestedByRole === "COORDINATOR"
            ? MAX_REASSIGNMENT_COORDINATOR_REQUESTS
            : MAX_REASSIGNMENT_USER_REQUESTS;
    }
    static async invalidateBookingCache(bookingId) {
        const operations = [
            RedisCacheService.deleteByPattern(CacheKeys.bookingListPattern()),
            RedisCacheService.delete(CacheKeys.bookingStats()),
        ];
        if (bookingId) {
            operations.push(RedisCacheService.delete(CacheKeys.bookingDetail(bookingId)), RedisCacheService.delete(CacheKeys.bookingInvoice(bookingId)));
        }
        await Promise.all(operations);
    }
    static buildCustomerPricing(pricing) {
        return {
            baseAmount: pricing.baseAmount,
            addonAmount: pricing.addonAmount,
            subtotal: pricing.subtotal,
            couponId: pricing.couponId,
            couponCode: pricing.couponCode,
            discountAmount: pricing.discountAmount,
            taxSummary: pricing.taxSummary,
            grandTotal: pricing.grandTotal,
        };
    }
    static sanitizeBookingEntriesForNonAdmin(entries = []) {
        return entries.map((entry) => {
            // DIRECT SERVICE
            if (entry.entryType === "SERVICE" && entry.serviceConfiguration) {
                const serviceConfiguration = entry.serviceConfiguration;
                const { commissionPercentage: _commissionPercentage, commissionAmount: _commissionAmount, ...safeServicePricing } = serviceConfiguration.pricing ?? {};
                return {
                    ...entry,
                    serviceConfiguration: {
                        ...serviceConfiguration,
                        pricing: safeServicePricing,
                    },
                };
            }
            // PACKAGE
            if (entry.entryType === "PACKAGE" && entry.packageConfiguration) {
                const packageConfiguration = entry.packageConfiguration;
                const { commissionPercentage: _packageCommissionPercentage, commissionBaseAmount: _packageCommissionBaseAmount, commissionAmount: _packageCommissionAmount, coordinatorPayableAmount: _packageCoordinatorPayableAmount, ...safePackagePricing } = packageConfiguration.pricing ?? {};
                const sanitizeService = (service) => {
                    const { commissionPercentage: _commissionPercentage, commissionAmount: _commissionAmount, ...safePricing } = service.pricing ?? {};
                    return {
                        ...service,
                        pricing: safePricing,
                    };
                };
                return {
                    ...entry,
                    packageConfiguration: {
                        ...packageConfiguration,
                        selectedServices: packageConfiguration.selectedServices?.map(sanitizeService) ?? [],
                        addonServices: packageConfiguration.addonServices?.map(sanitizeService) ?? [],
                        pricing: safePackagePricing,
                    },
                };
            }
            return entry;
        });
    }
    static async assignReplacementCoordinatorRequest(params) {
        const { booking, coordinatorId, requestedBy, assignmentType, session: externalSession, } = params;
        if (!booking.assignment || !booking.assignment.reassignment) {
            throw new Error("Active reassignment not found");
        }
        const reassignment = booking.assignment.reassignment;
        if (reassignment.status !== "PENDING_REPLACEMENT" &&
            reassignment.status !== "REPLACEMENT_REQUESTED") {
            throw new Error("Reassignment is not waiting for a replacement");
        }
        const currentCoordinatorId = booking.assignment.assignedCoordinatorId;
        if (!currentCoordinatorId) {
            throw new Error("Current assigned coordinator not found");
        }
        if (currentCoordinatorId.toString() === coordinatorId.toString()) {
            throw new Error("Replacement coordinator must be different from the current coordinator");
        }
        if (!booking.scheduledAt ||
            booking.scheduledAt <= new Date() ||
            booking.execution?.startedAt ||
            booking.payment.status !== "PAID") {
            throw new Error("Booking is no longer eligible for replacement");
        }
        const currentRound = booking.assignment.currentRound ?? 1;
        booking.assignment.requests ??= [];
        const currentRoundRequests = booking.assignment.requests.filter((request) => (request.assignmentRound ?? 1) === currentRound);
        // USER reassignment: allow up to 3 MANUAL requests in parallel. NOMINATED coordinator/admin reassignment remains single-target.
        if (reassignment.mode === "AUTO" && assignmentType === "MANUAL") {
            const manualRequestCount = currentRoundRequests.filter((request) => request.assignmentType === "MANUAL").length;
            const manualRequestLimit = this.getReassignmentManualRequestLimit(reassignment.requestedByRole);
            if (manualRequestCount >= manualRequestLimit) {
                throw new Error(`You can send reassignment requests to a maximum of ${manualRequestLimit} coordinators`);
            }
            // Once automatic fallback has started, manual selection is closed.
            const automaticFallbackStarted = currentRoundRequests.some((request) => request.assignmentType === "AUTO");
            if (automaticFallbackStarted) {
                throw new Error("Automatic replacement assignment has already started");
            }
        }
        if (reassignment.mode === "AUTO" && assignmentType === "AUTO") {
            const autoRequestCount = currentRoundRequests.filter((request) => request.assignmentType === "AUTO").length;
            if (autoRequestCount >= MAX_REASSIGNMENT_AUTO_ATTEMPTS) {
                throw new Error("Maximum automatic reassignment attempts reached");
            }
        }
        const coordinatorObjectId = new Types.ObjectId(coordinatorId.toString());
        const alreadyRequested = currentRoundRequests.some((request) => request.coordinatorId?.toString() === coordinatorObjectId.toString());
        if (alreadyRequested) {
            throw new Error("This coordinator has already received this reassignment request");
        }
        const locationIds = this.getBookingLocationIds(booking);
        if (locationIds.length === 0) {
            throw new Error("No service location found in booking");
        }
        // Revalidate the coordinator at send-time.
        const coordinatorQuery = User.findOne({
            _id: coordinatorObjectId,
            role: Role.COORDINATOR,
            isActive: true,
            isDocumentVerified: true,
            "coordinatorProfile.approvalStatus": "APPROVED",
            "coordinatorProfile.availabilityStatus": "AVAILABLE",
            "coordinatorProfile.unavailableDates": this.buildCoordinatorUnavailableDateFilter(booking.scheduledAt),
            "coordinatorProfile.serviceableLocations.locationId": { $all: locationIds },
            ...(assignmentType === "AUTO" ? { "coordinatorProfile.autoAssignmentEnabled": true } : {}),
        });
        if (externalSession) {
            coordinatorQuery.session(externalSession);
        }
        const coordinator = await coordinatorQuery;
        if (!coordinator) {
            throw new Error("Replacement coordinator is not available for this booking");
        }
        if (!(await this.hasCoordinatorCapacity(booking, coordinator, booking.scheduledAt, externalSession)))
            throw new Error("Replacement coordinator has reached capacity or has a conflicting slot");
        const now = new Date();
        const responseDeadlineAt = cappedDeadline(now, booking.scheduledAt, bookingPolicy.responseMs);
        booking.assignment.requests.push({
            coordinatorId: coordinatorObjectId,
            status: "PENDING",
            assignmentRound: currentRound,
            assignmentType,
            requestedBy: new Types.ObjectId(requestedBy.toString()),
            requestedAt: now,
            responseDeadlineAt,
            scheduledAt: booking.scheduledAt,
        });
        // NOMINATED reassignment has exactly one intended replacement. AUTO/USER reassignment can have multiple pending coordinators, so replacementCoordinatorId must NOT be overwritten for each pending request. It is written only when a winner accepts.
        if (reassignment.mode === "NOMINATED") {
            reassignment.replacementCoordinatorId = coordinatorObjectId;
        }
        reassignment.status = "REPLACEMENT_REQUESTED";
        const persist = async (session) => {
            await booking.save({ session });
            await OutboxService.createEvent({
                eventId: `BOOKING.ASSIGNMENT_REQUESTED:${booking._id.toString()}:${currentRound}:${coordinatorObjectId.toString()}`,
                eventType: DOMAIN_EVENTS.BOOKING_ASSIGNMENT_REQUESTED,
                aggregateType: "BOOKING",
                aggregateId: booking._id.toString(),
                payload: {
                    bookingId: booking._id.toString(),
                    bookingReference: booking.bookingReference,
                    coordinatorId: coordinatorObjectId.toString(),
                    scheduledAt: booking.scheduledAt,
                    responseDeadlineAt,
                    coordinatorPayableAmount: booking.pricing.coordinatorPayableAmount,
                },
                session,
            });
        };
        if (externalSession) {
            await persist(externalSession);
            return booking;
        }
        await mongoose.connection.transaction(async (session) => {
            await persist(session);
        });
        return booking;
    }
    static handleFailedReassignmentAttempt(booking, failureReason) {
        const reassignment = booking.assignment?.reassignment;
        if (!reassignment) {
            return;
        }
        const currentRound = booking.assignment.currentRound ?? 1;
        const now = new Date();
        const currentRoundRequests = (booking.assignment.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === currentRound);
        const hasOtherPending = currentRoundRequests.some((request) => request.status === "PENDING");
        // NOMINATED reassignment is intentionally single-target. A rejection/expiry ends this reassignment and the original coordinator remains responsible.
        if (reassignment.mode === "NOMINATED") {
            if (hasOtherPending) {
                reassignment.status = "REPLACEMENT_REQUESTED";
                return;
            }
            reassignment.status = "FAILED";
            reassignment.failedAt = now;
            reassignment.failureReason = failureReason;
            booking.status = "ASSIGNED";
            booking.assignment.status = "ACCEPTED";
            return;
        }
        // USER/AUTO reassignment can have up to three MANUAL requests outstanding at once. If another request is still waiting, keep the reassignment active and do not start fallback assignment yet.
        if (hasOtherPending) {
            reassignment.status = "REPLACEMENT_REQUESTED";
            booking.status = "ASSIGNED";
            booking.assignment.status = "ACCEPTED";
            return;
        }
        // No manual/auto request is currently waiting. PENDING_REPLACEMENT means: - user may still send another MANUAL request if below the limit, OR - processAutoAssignments() may start fallback once the manual limit   is exhausted / selection window expires.
        reassignment.status = "PENDING_REPLACEMENT";
        booking.set("assignment.reassignment.replacementCoordinatorId", undefined);
        booking.status = "ASSIGNED";
        booking.assignment.status = "ACCEPTED";
    }
    static clearAcceptedCoordinator(booking) {
        // Do NOT use: delete booking.assignment.assignedCoordinatorId on Mongoose nested paths. booking.set() ensures Mongoose tracks these paths and persists them as unset.
        booking.set("assignment.assignedCoordinatorId", undefined);
        booking.set("assignment.assignedAt", undefined);
        booking.set("assignment.coordinatorAcceptedAt", undefined);
        booking.set("assignment.responseDeadlineAt", undefined);
    }
    static async recordPaymentIncident(params) {
        const key = crypto
            .createHash("sha256")
            .update(params.orderId + ":" + params.paymentId)
            .digest("hex");
        const now = new Date();
        await BookingPaymentIncident.updateOne({ _id: key }, {
            $setOnInsert: {
                bookingId: params.bookingId,
                providerOrderId: params.orderId,
                providerPaymentId: params.paymentId,
                amount: params.amount,
                currency: params.currency ?? "INR",
                reason: params.reason,
                status: "OPEN",
                firstSeenAt: now,
            },
            $set: { lastSeenAt: now },
        }, { upsert: true, session: params.session });
        const recorded = await BookingPaymentIncident.findById(key).session(params.session);
        if (recorded?.status === "RESOLVED")
            return;
        // Only block reconciliation of the current order; a superseded order must
        // not block a correctly paid newer order. The incident remains visible.
        if (params.reason !== "SUPERSEDED_ORDER" && params.reason !== "DUPLICATE_CAPTURE") {
            await Booking.updateOne({ _id: params.bookingId, "payment.providerOrderId": params.orderId }, {
                $set: {
                    "payment.reconciliationState": "REVIEW_REQUIRED",
                    "payment.reconciliationCheckedAt": now,
                },
                $unset: { "payment.nextReconciliationAt": 1 },
            }, { session: params.session });
        }
    }
    static async confirmSuccessfulPayment(params) {
        const { bookingId, orderId, providerPaymentId, amountPaid, paymentMethod, currency, paidAt = new Date(), } = params;
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
            throw new Error("Invalid payment amount");
        }
        const session = await mongoose.startSession();
        let paymentConfirmed = false;
        let confirmedUserId = null;
        try {
            await session.withTransaction(async () => {
                paymentConfirmed = false;
                confirmedUserId = null;
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking)
                    throw new Error("Booking not found for payment order");
                const priorIncidentId = crypto
                    .createHash("sha256")
                    .update(orderId + ":" + providerPaymentId)
                    .digest("hex");
                const previouslyResolved = await BookingPaymentIncident.findById(priorIncidentId).session(session);
                if (previouslyResolved?.status === "RESOLVED")
                    return;
                if (params.resolution) {
                    const record = await BookingPaymentIncident.findOne({
                        _id: params.resolution.id,
                        bookingId: booking._id,
                        status: "OPEN",
                        providerOrderId: orderId,
                        providerPaymentId,
                    }).session(session);
                    if (!record)
                        throw new HttpError(409, "Incident no longer open");
                    if (!booking.scheduledAt || +booking.scheduledAt <= Date.now())
                        throw new HttpError(409, "Booking schedule has elapsed");
                    const other = await BookingPaymentIncident.exists({
                        bookingId: booking._id,
                        providerOrderId: orderId,
                        status: "OPEN",
                        _id: { $ne: record._id },
                    }).session(session);
                    if (other)
                        throw new HttpError(409, "Other open captures require review");
                }
                const incident = async (reason) => params.resolution
                    ? Promise.reject(new HttpError(409, "Payment cannot safely be applied: " + reason))
                    : this.recordPaymentIncident({
                        bookingId: booking._id,
                        orderId,
                        paymentId: providerPaymentId,
                        amount: amountPaid,
                        ...(currency ? { currency } : {}),
                        reason,
                        session,
                    });
                if (booking.payment.providerOrderId !== orderId) {
                    if (!booking.payment.previousProviderOrderIds?.includes(orderId))
                        throw new Error("Booking not found for payment order");
                    await incident("SUPERSEDED_ORDER");
                    return;
                }
                // Never modify a paid/refunded booking, including replayed success webhooks.
                if (["PAID", "REFUNDED", "PARTIAL_REFUND"].includes(booking.payment.status)) {
                    if (booking.payment.providerPaymentId !== providerPaymentId)
                        await incident("DUPLICATE_CAPTURE");
                    return;
                }
                if (booking.payment.reconciliationState === "REVIEW_REQUIRED" && !params.resolution) {
                    await incident("CART_STATE_CONFLICT");
                    return;
                }
                if (!canConfirmPayment(booking.status, booking.payment.status)) {
                    await incident("LATE_PAYMENT");
                    return;
                }
                if (!sameAmount(booking.pricing.grandTotal, amountPaid) ||
                    (currency && currency !== "INR")) {
                    await incident("AMOUNT_MISMATCH");
                    return;
                }
                // Avoid applying money to a cart that was released or reused by another checkout.
                const checkout = await Cart.findOne({
                    _id: booking.cartId,
                    status: "CHECKOUT_PENDING",
                    activeBookingId: booking._id,
                }).session(session);
                if (!checkout) {
                    await incident("CART_STATE_CONFLICT");
                    return;
                }
                const assignmentExpiresAt = new Date(Math.min(+new Date() + bookingPolicy.selectionMs, +(booking.scheduledAt ?? new Date())));
                const paidUpdate = await Booking.updateOne({
                    _id: booking._id,
                    "payment.providerOrderId": orderId,
                    status: "PENDING_PAYMENT",
                    "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
                }, {
                    $set: {
                        "payment.status": "PAID",
                        "payment.amountPaid": amountPaid,
                        "payment.providerPaymentId": providerPaymentId,
                        "payment.gateway": "CASHFREE",
                        ...(paymentMethod ? { "payment.paymentMethod": paymentMethod } : {}),
                        "payment.paidAt": paidAt,
                        status: "CONFIRMED",
                        "assignment.status": "PENDING_SELECTION",
                        "assignment.assignmentExpiresAt": assignmentExpiresAt,
                    },
                    $unset: {
                        paymentExpiresAt: 1,
                        "payment.failureReason": 1,
                        "payment.reconciliationState": 1,
                        "payment.nextReconciliationAt": 1,
                    },
                }, { session });
                // Another request won the race.
                if (paidUpdate.modifiedCount === 0) {
                    return;
                }
                // Cart payment state must change together with Booking state.
                await Cart.updateOne({ _id: booking.cartId, activeBookingId: booking._id, status: "CHECKOUT_PENDING" }, {
                    $set: { status: "CHECKED_OUT", checkedOutAt: paidAt },
                    $unset: { checkoutExpiresAt: 1 },
                }, { session });
                // Coupon usage belongs to the same successful-payment transaction.
                if (booking.pricing.couponId) {
                    await Coupon.updateOne({ _id: booking.pricing.couponId }, { $inc: { usedCount: 1 } }, { session });
                }
                if (booking.userId) {
                    confirmedUserId = booking.userId.toString();
                    await OutboxService.createEvent({
                        eventId: `BOOKING.CONFIRMED:${booking._id.toString()}`,
                        eventType: DOMAIN_EVENTS.BOOKING_CONFIRMED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: confirmedUserId,
                            paidAt,
                            amountPaid,
                            scheduledAt: booking.scheduledAt ?? null,
                        },
                        session,
                    });
                }
                await AuditLogService.record({
                    actorRole: "SYSTEM",
                    action: "finance.booking.payment_confirmed",
                    resourceType: "booking",
                    resourceId: booking._id.toString(),
                    outcome: "SUCCESS",
                }, session);
                if (params.resolution) {
                    const completed = await BookingPaymentIncident.updateOne({ _id: params.resolution.id, status: "OPEN" }, {
                        $set: {
                            status: "RESOLVED",
                            resolution: {
                                action: "APPLY_PAYMENT",
                                reason: params.resolution.reason,
                                actorId: new Types.ObjectId(params.resolution.actorId),
                                resolvedAt: new Date(),
                            },
                        },
                    }, { session });
                    if (!completed.modifiedCount)
                        throw new HttpError(409, "Incident changed during resolution");
                    await AuditLogService.record({
                        actorRole: "ADMIN",
                        actorId: params.resolution.actorId,
                        action: "finance.payment_incident.apply",
                        resourceType: "payment_incident",
                        resourceId: params.resolution.id,
                        outcome: "SUCCESS",
                    }, session);
                }
                paymentConfirmed = true;
            });
        }
        finally {
            await session.endSession();
        }
        // These should happen only if THIS request actually performed the PAID transition.
        if (paymentConfirmed) {
            await this.invalidateBookingCache(bookingId);
            // Post-payment recovery cron owns beneficiary and referral follow-up independently of notifications.
        }
        return paymentConfirmed;
    }
    static async applyPaymentIncident(id, actorId, reason) {
        const record = await BookingPaymentIncident.findById(id);
        if (!record?.bookingId)
            throw new HttpError(404, "Booking payment incident not found");
        if (record.status === "RESOLVED") {
            if (record.resolution?.action !== "APPLY_PAYMENT")
                throw new HttpError(409, "Incident already resolved differently");
            return record;
        }
        const { payment } = await verifyIncidentEvidence(record, "APPLY_PAYMENT");
        const confirmed = await this.confirmSuccessfulPayment({
            bookingId: String(record.bookingId),
            orderId: record.providerOrderId,
            providerPaymentId: record.providerPaymentId,
            amountPaid: Number(payment.payment_amount),
            currency: record.currency,
            ...(payment.payment_group ? { paymentMethod: payment.payment_group } : {}),
            resolution: { id, actorId, reason },
        });
        const updated = await BookingPaymentIncident.findById(id);
        if (!confirmed &&
            !(updated?.status === "RESOLVED" && updated.resolution?.action === "APPLY_PAYMENT"))
            throw new HttpError(409, "Payment cannot safely be applied");
        return updated;
    }
    static generateBeneficiaryAccessToken() {
        const token = crypto.randomBytes(32).toString("hex");
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        return { token, tokenHash };
    }
    static hashBeneficiaryAccessToken(token) {
        return crypto.createHash("sha256").update(token).digest("hex");
    }
    static buildServiceExecutions(booking) {
        const serviceExecutions = [];
        for (const entry of booking.entries ?? []) {
            // DIRECT SERVICE
            if (entry.entryType === "SERVICE" && entry.serviceConfiguration?.serviceId) {
                serviceExecutions.push({
                    executionId: crypto.randomUUID(),
                    serviceId: new Types.ObjectId(entry.serviceConfiguration.serviceId.toString()),
                    status: "PENDING",
                });
            }
            // PACKAGE
            if (entry.entryType === "PACKAGE" && entry.packageConfiguration) {
                const packageServices = [
                    ...(entry.packageConfiguration.selectedServices ?? []),
                    ...(entry.packageConfiguration.addonServices ?? []),
                ];
                for (const service of packageServices) {
                    if (!service.serviceId) {
                        continue;
                    }
                    serviceExecutions.push({
                        executionId: crypto.randomUUID(),
                        serviceId: new Types.ObjectId(service.serviceId.toString()),
                        status: "PENDING",
                    });
                }
            }
        }
        return serviceExecutions;
    }
    static getBookingLocationIds(booking) {
        const locationIds = new Set();
        for (const entry of booking.entries ?? []) {
            if (entry.entryType === "SERVICE" && entry.serviceConfiguration?.location?.locationId) {
                locationIds.add(entry.serviceConfiguration.location.locationId.toString());
            }
            if (entry.entryType === "PACKAGE" && entry.packageConfiguration) {
                const packageServices = [
                    ...(entry.packageConfiguration.selectedServices ?? []),
                    ...(entry.packageConfiguration.addonServices ?? []),
                ];
                for (const service of packageServices) {
                    if (service.location?.locationId) {
                        locationIds.add(service.location.locationId.toString());
                    }
                }
            }
        }
        return Array.from(locationIds).map((locationId) => new Types.ObjectId(locationId));
    }
    static getRequestedCoordinatorIds(booking, scheduledAt, assignmentRound) {
        if (!scheduledAt) {
            return [];
        }
        const requests = booking.assignment?.requests ?? [];
        const currentRound = assignmentRound ?? booking.assignment?.currentRound ?? 1;
        const targetDate = new Date(scheduledAt);
        const { startOfDay, endOfDay } = indianBookingDayRange(targetDate);
        return requests
            .filter((request) => (request.assignmentRound ?? 1) === currentRound &&
            request.scheduledAt &&
            request.scheduledAt >= startOfDay &&
            request.scheduledAt <= endOfDay)
            .map((request) => request.coordinatorId)
            .filter(Boolean)
            .map((coordinatorId) => new Types.ObjectId(coordinatorId.toString()));
    }
    static getUnavailableDateRange(scheduledAt) {
        return indianLeaveDateRange(scheduledAt);
    }
    static buildCoordinatorUnavailableDateFilter(scheduledAt) {
        const { startOfDay, endOfDay } = this.getUnavailableDateRange(scheduledAt);
        return { $not: { $elemMatch: { $gte: startOfDay, $lt: endOfDay } } };
    }
    static coordinatorEligibility(booking, target, auto = false) {
        const locationIds = this.getBookingLocationIds(booking);
        if (!locationIds.length)
            throw new Error("No service location found in booking");
        return {
            role: Role.COORDINATOR,
            isActive: true,
            isDocumentVerified: true,
            "coordinatorProfile.approvalStatus": "APPROVED",
            "coordinatorProfile.availabilityStatus": "AVAILABLE",
            "coordinatorProfile.unavailableDates": this.buildCoordinatorUnavailableDateFilter(target),
            "coordinatorProfile.serviceableLocations.locationId": { $all: locationIds },
            ...(auto ? { "coordinatorProfile.autoAssignmentEnabled": true } : {}),
        };
    }
    static async hasCoordinatorCapacity(booking, coordinator, target, session) {
        const { startOfDay, endOfDay } = indianBookingDayRange(target);
        const base = {
            _id: { $ne: booking._id },
            isDeleted: false,
            "assignment.assignedCoordinatorId": coordinator._id,
            status: { $in: ["ASSIGNED", "IN_PROGRESS"] },
        };
        const day = Booking.countDocuments({
            ...base,
            scheduledAt: { $gte: startOfDay, $lte: endOfDay },
        });
        const overlap = Booking.exists({ ...base, scheduledAt: overlapRange(target) });
        if (session) {
            day.session(session);
            overlap.session(session);
        }
        const count = await day;
        return count < (coordinator.coordinatorProfile?.maxDailyBookings ?? 5) && !(await overlap);
    }
    static async lockCoordinatorCapacity(booking, coordinatorId, target, session, auto = false) {
        // Real write to the coordinator record forces concurrent accepts/reschedules
        // for different bookings to conflict and retry against a fresh snapshot.
        const coordinator = await User.findOneAndUpdate({ _id: coordinatorId, ...this.coordinatorEligibility(booking, target, auto) }, { $inc: { "coordinatorProfile.bookingScheduleVersion": 1 } }, { new: true, session });
        if (!coordinator || !(await this.hasCoordinatorCapacity(booking, coordinator, target, session)))
            return null;
        return coordinator;
    }
    static closePending(booking, reason, now = new Date()) {
        for (const request of booking.assignment?.requests ?? []) {
            if (request.status === "PENDING") {
                request.status = "CANCELLED";
                request.closureReason = reason;
                request.respondedAt = now;
            }
        }
    }
    static clearHandover(booking, reason, now = new Date()) {
        this.closePending(booking, "SYSTEM_CANCELLED", now);
        if (activeHandover(booking.assignment?.reassignment)) {
            booking.assignment.reassignment.status = "FAILED";
            booking.assignment.reassignment.failureReason = reason;
            booking.assignment.reassignment.failedAt = now;
        }
        booking.set("assignment.pendingReschedule", undefined);
        booking.set("assignment.assignmentExpiresAt", undefined);
        booking.set("assignment.responseDeadlineAt", undefined);
    }
    static async bookingNotice(booking, kind, message, session, coordinatorId) {
        await OutboxService.createEvent({
            // One event per business transition/round; request-level notices use a request-specific suffix.
            eventId: `BOOKING.LIFECYCLE:${booking._id}:${booking.assignment?.currentRound ?? 1}:${kind}`,
            eventType: DOMAIN_EVENTS.BOOKING_LIFECYCLE,
            aggregateType: "BOOKING",
            aggregateId: String(booking._id),
            payload: {
                bookingId: String(booking._id),
                userId: booking.userId?.toString(),
                coordinatorId,
                bookingReference: booking.bookingReference,
                kind,
                message,
            },
            session,
        });
    }
    static async findNextAvailableCoordinator(booking, excludedCoordinatorIds = [], scheduledAt) {
        const locationIds = this.getBookingLocationIds(booking);
        const targetScheduledAt = scheduledAt ?? booking.scheduledAt;
        if (!targetScheduledAt) {
            return null;
        }
        const query = {
            role: Role.COORDINATOR,
            isActive: true,
            isDocumentVerified: true,
            "coordinatorProfile.approvalStatus": "APPROVED",
            "coordinatorProfile.availabilityStatus": "AVAILABLE",
            "coordinatorProfile.autoAssignmentEnabled": true,
            "coordinatorProfile.unavailableDates": this.buildCoordinatorUnavailableDateFilter(targetScheduledAt),
        };
        if (locationIds.length > 0) {
            query["coordinatorProfile.serviceableLocations.locationId"] = { $all: locationIds };
        }
        if (excludedCoordinatorIds.length > 0) {
            query._id = { $nin: excludedCoordinatorIds };
        }
        if (!locationIds.length || targetScheduledAt <= new Date())
            return null;
        // Examine all ordered candidates in bounded pages rather than repeatedly
        // ignoring eligible coordinators outside a fixed top-20 pool.
        for (let offset = 0;; offset += 50) {
            const candidates = await User.find(query)
                .sort({
                "coordinatorProfile.totalAssignedBookings": 1,
                "coordinatorProfile.averageRating": -1,
                _id: 1,
            })
                .skip(offset)
                .limit(50)
                .lean();
            for (const coordinator of candidates)
                if (await this.hasCoordinatorCapacity(booking, coordinator, targetScheduledAt))
                    return coordinator;
            if (candidates.length < 50)
                break;
        }
        return null;
    }
    static async assignCoordinatorRequest(params) {
        const { booking, coordinatorId, selectedBy, assignmentType, scheduledAt } = params;
        const now = new Date();
        booking.assignment ??= { status: "NOT_STARTED", currentRound: 1, requests: [] };
        booking.assignment.requests ??= [];
        booking.assignment.currentRound ??= 1;
        const targetScheduledAt = scheduledAt ?? booking.scheduledAt;
        if (!targetScheduledAt) {
            throw new Error("Booking schedule is required");
        }
        const responseDeadlineAt = cappedDeadline(now, booking.assignment.assignedCoordinatorId &&
            booking.scheduledAt &&
            booking.scheduledAt < targetScheduledAt
            ? booking.scheduledAt
            : targetScheduledAt, bookingPolicy.responseMs);
        const coordinatorObjectId = new Types.ObjectId(coordinatorId.toString());
        // Reschedule coordinator-change flow: user may manually send requests to at most 3 coordinators in the same reschedule assignment round.
        const pendingReschedule = booking.assignment.pendingReschedule;
        const isCurrentRescheduleRound = assignmentType === "MANUAL" &&
            pendingReschedule &&
            pendingReschedule.assignmentRound === booking.assignment.currentRound &&
            pendingReschedule.requestedScheduledAt?.getTime() === targetScheduledAt.getTime();
        if (isCurrentRescheduleRound) {
            const manualRescheduleRequests = booking.assignment.requests.filter((request) => (request.assignmentRound ?? 1) === booking.assignment.currentRound &&
                request.assignmentType === "MANUAL");
            if (manualRescheduleRequests.length >= MAX_RESCHEDULE_USER_REQUESTS) {
                throw new Error(`You can send reschedule requests to a maximum of ${MAX_RESCHEDULE_USER_REQUESTS} coordinators`);
            }
            // After automatic fallback begins, user manual selection is closed.
            const automaticFallbackStarted = booking.assignment.requests.some((request) => (request.assignmentRound ?? 1) === booking.assignment.currentRound &&
                request.assignmentType === "AUTO");
            if (automaticFallbackStarted) {
                throw new Error("Automatic coordinator assignment has already started for this reschedule");
            }
        }
        const duplicateRequest = booking.assignment.requests.find((request) => request.coordinatorId?.toString() === coordinatorObjectId.toString() &&
            (request.assignmentRound ?? 1) === booking.assignment.currentRound);
        if (duplicateRequest) {
            throw new Error("This coordinator has already received this booking request in the current assignment round");
        }
        booking.assignment.requests.push({
            coordinatorId: coordinatorObjectId,
            status: "PENDING",
            assignmentRound: booking.assignment.currentRound,
            assignmentType,
            requestedBy: selectedBy ? new Types.ObjectId(selectedBy.toString()) : undefined,
            requestedAt: now,
            responseDeadlineAt,
            scheduledAt: targetScheduledAt,
        });
        booking.assignment.status = "PENDING_RESPONSE";
        booking.assignment.assignmentType = assignmentType;
        booking.assignment.assignedBy = selectedBy
            ? new Types.ObjectId(selectedBy.toString())
            : undefined;
        // Manual customer-selection window is over
        // once any coordinator request is sent.
        booking.set("assignment.assignmentExpiresAt", undefined);
        // Release any previously accepted coordinator. This is required for: - normal reassignment - reschedule with coordinator change - any new assignment round The next coordinator must be able to atomically claim this booking.
        if (pendingReschedule && booking.assignment.assignedCoordinatorId) {
            booking.assignment.status = "ACCEPTED";
            booking.status = "ASSIGNED";
        }
        else {
            this.clearAcceptedCoordinator(booking);
            booking.status = "ASSIGNMENT_PENDING";
        }
        booking.assignment.responseDeadlineAt = responseDeadlineAt;
        await mongoose.connection.transaction(async (session) => {
            const eligible = await User.findOne({
                _id: coordinatorObjectId,
                ...this.coordinatorEligibility(booking, targetScheduledAt, assignmentType === "AUTO"),
            }).session(session);
            if (!eligible ||
                !(await this.hasCoordinatorCapacity(booking, eligible, targetScheduledAt, session)))
                throw new Error("Coordinator is not available for the selected booking date");
            await booking.save({ session });
            if (pendingReschedule &&
                booking.assignment.requests.filter((r) => r.assignmentRound === booking.assignment?.currentRound).length === 1) {
                await this.bookingNotice(booking, "RESCHEDULE_REQUESTED", "A new date has been requested. Your original booking remains valid until a replacement accepts.", session, booking.assignment.assignedCoordinatorId?.toString());
            }
            await OutboxService.createEvent({
                eventId: `BOOKING.ASSIGNMENT_REQUESTED:${booking._id.toString()}:${booking.assignment.currentRound}:${coordinatorObjectId.toString()}`,
                eventType: DOMAIN_EVENTS.BOOKING_ASSIGNMENT_REQUESTED,
                aggregateType: "BOOKING",
                aggregateId: booking._id.toString(),
                payload: {
                    bookingId: booking._id.toString(),
                    bookingReference: booking.bookingReference,
                    coordinatorId: coordinatorObjectId.toString(),
                    scheduledAt: targetScheduledAt,
                    responseDeadlineAt,
                    coordinatorPayableAmount: booking.pricing.coordinatorPayableAmount,
                },
                session,
            });
        });
        return booking;
    }
    static calculateExecutionProgress(serviceExecutions) {
        if (!serviceExecutions.length) {
            return 0;
        }
        const resolvedServices = serviceExecutions.filter((service) => service.status === "COMPLETED" ||
            service.status === "SKIPPED" ||
            service.status === "CANCELLED").length;
        return Math.round((resolvedServices / serviceExecutions.length) * 100);
    }
    static addMilestoneIfMissing(booking, code, completedBy, notes) {
        booking.execution ??= {
            stage: "NOT_STARTED",
            serviceExecutions: [],
            milestones: [],
            progressPercentage: 0,
        };
        booking.execution.milestones ??= [];
        const alreadyExists = booking.execution.milestones.some((milestone) => milestone.code === code);
        if (alreadyExists) {
            return;
        }
        booking.execution.milestones.push({
            code,
            completedAt: new Date(),
            completedBy: completedBy ? new Types.ObjectId(completedBy.toString()) : undefined,
            notes,
        });
    }
    static async process(req) {
        const rawBody = req.body.toString("utf-8");
        const signature = req.header("x-webhook-signature") || "";
        const timestamp = req.header("x-webhook-timestamp") || "";
        const valid = CashfreeService.verifyWebhookSignature(rawBody, signature, timestamp);
        if (!valid) {
            const error = new Error("Invalid webhook signature");
            error.statusCode = 401;
            throw error;
        }
        const payload = JSON.parse(rawBody);
        if (payload?.data?.test_object) {
            console.log("Cashfree webhook test received");
            return;
        }
        const orderId = payload?.data?.order?.order_id;
        const paymentId = payload?.data?.payment?.cf_payment_id;
        const paymentStatus = payload?.data?.payment?.payment_status;
        const paymentAmount = payload?.data?.payment?.payment_amount;
        const paymentGroup = payload?.data?.payment?.payment_group;
        if (typeof orderId !== "string" || !orderId) {
            throw new Error("Missing order id");
        }
        // FAMILY RESEARCH PAYMENT
        if (FamilyResearchPaymentService.isResearchOrder(orderId)) {
            if (paymentStatus === "SUCCESS") {
                const result = await FamilyResearchPaymentService.syncPayment(orderId);
                if (!result.confirmed && result.cashfreeOrderStatus !== "REVIEW_REQUIRED") {
                    throw new Error("Research payment confirmation is pending");
                }
            }
            // Failed or abandoned payment attempts do not necessarily mean the entire order has failed.
            return;
        }
        // Booking order IDs are recorded before creating the Cashfree order.
        const booking = await Booking.findOne({
            isDeleted: false,
            $or: [
                { "payment.providerOrderId": orderId },
                { "payment.previousProviderOrderIds": orderId },
            ],
        });
        if (!booking)
            throw new Error("Booking not found for Cashfree order");
        if (paymentStatus === "SUCCESS") {
            // A provider may report SUCCESS for an authorization before capture.
            // Let reconciliation confirm captured funds rather than advancing the booking.
            if (payload?.data?.payment?.is_captured === false) {
                await Booking.updateOne({
                    _id: booking._id,
                    status: "PENDING_PAYMENT",
                    "payment.providerOrderId": orderId,
                    "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
                    "payment.reconciliationState": { $nin: ["CLOSED", "REVIEW_REQUIRED"] },
                }, { $set: { "payment.nextReconciliationAt": new Date() } });
                return;
            }
            if (!paymentId)
                throw new Error("Missing Cashfree payment ID");
            const amount = Number(paymentAmount);
            const rawPaidAt = payload?.data?.payment?.payment_completion_time ?? payload?.data?.payment?.payment_time;
            const paidAt = rawPaidAt && !Number.isNaN(new Date(rawPaidAt).getTime())
                ? new Date(rawPaidAt)
                : new Date();
            await this.confirmSuccessfulPayment({
                bookingId: booking._id.toString(),
                orderId,
                providerPaymentId: String(paymentId),
                amountPaid: amount,
                paidAt,
                ...(typeof paymentGroup === "string" && paymentGroup
                    ? { paymentMethod: paymentGroup }
                    : {}),
                ...(typeof payload?.data?.payment?.payment_currency === "string"
                    ? { currency: payload.data.payment.payment_currency }
                    : {}),
            });
            return;
        }
        // A failed attempt does not close an active Cashfree order. Ignore stale
        // failure/abandonment callbacks after success, refund, cancellation or retry.
        if (paymentStatus !== "FAILED")
            return;
        const session = await mongoose.startSession();
        let changed = false;
        try {
            await session.withTransaction(async () => {
                const failedUpdate = await Booking.updateOne({
                    _id: booking._id,
                    isDeleted: false,
                    status: "PENDING_PAYMENT",
                    "payment.providerOrderId": orderId,
                    "payment.status": { $in: ["PENDING", "PROCESSING"] },
                    "payment.reconciliationState": { $ne: "REVIEW_REQUIRED" },
                }, {
                    $set: {
                        "payment.status": "FAILED",
                        "payment.failureReason": "Payment attempt failed",
                        "payment.nextReconciliationAt": new Date(),
                    },
                }, { session });
                changed = failedUpdate.modifiedCount > 0;
                if (changed && booking.userId) {
                    await OutboxService.createEvent({
                        eventId: `PAYMENT.FAILED:${booking._id.toString()}:${paymentId ?? orderId}`,
                        eventType: DOMAIN_EVENTS.PAYMENT_FAILED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: booking.userId.toString(),
                            reason: "Payment attempt failed",
                        },
                        session,
                    });
                }
            });
        }
        finally {
            await session.endSession();
        }
        if (changed)
            await this.invalidateBookingCache(booking._id.toString());
    }
    // Reserve a stable provider order ID before any external call. A lost response
    // or concurrent retry uses the SAME Cashfree order, never a new chargeable order.
    static async ensureCheckoutPaymentOrder(bookingId, userId) {
        let booking = await Booking.findOne({ _id: bookingId, userId, isDeleted: false });
        if (!booking)
            throw new Error("Booking not found");
        if (booking.payment.status === "PAID")
            return { paymentCompleted: true };
        if (!canConfirmPayment(booking.status, booking.payment.status) ||
            booking.payment.reconciliationState === "REVIEW_REQUIRED" ||
            !booking.paymentExpiresAt ||
            booking.paymentExpiresAt <= new Date())
            throw new HttpError(409, "Checkout is expired or awaiting payment verification");
        const cart = await Cart.exists({
            _id: booking.cartId,
            userId,
            status: "CHECKOUT_PENDING",
            activeBookingId: booking._id,
        });
        if (!cart)
            throw new HttpError(409, "Checkout is no longer active");
        if (!booking.payment.providerOrderId) {
            const orderId = `GX-${booking._id}-${crypto.randomBytes(6).toString("hex")}`;
            await Booking.updateOne({
                _id: booking._id,
                status: "PENDING_PAYMENT",
                paymentExpiresAt: { $gt: new Date() },
                "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
                "payment.reconciliationState": { $ne: "REVIEW_REQUIRED" },
                $or: [
                    { "payment.providerOrderId": { $exists: false } },
                    { "payment.providerOrderId": null },
                    { "payment.providerOrderId": "" },
                ],
            }, {
                $set: {
                    "payment.providerOrderId": orderId,
                    "payment.lastAttemptAt": new Date(),
                    "payment.nextReconciliationAt": new Date(),
                },
                $inc: { "payment.attempts": 1 },
            });
            booking = await Booking.findOne({ _id: bookingId, userId, isDeleted: false });
            if (!booking)
                throw new Error("Booking not found");
        }
        if (booking.payment.status === "PAID")
            return { paymentCompleted: true };
        if (!canConfirmPayment(booking.status, booking.payment.status) ||
            booking.payment.reconciliationState === "REVIEW_REQUIRED" ||
            !booking.paymentExpiresAt ||
            booking.paymentExpiresAt <= new Date())
            throw new HttpError(409, "Checkout is no longer active");
        const orderId = booking.payment.providerOrderId;
        if (!orderId)
            throw new HttpError(409, "Checkout order reservation failed; retry");
        if (booking.payment.paymentSessionId)
            return {
                orderId,
                paymentSessionId: booking.payment.paymentSessionId,
                reusedPaymentSession: true,
            };
        const order = await CashfreeService.createOrder({
            orderId,
            amount: booking.pricing.grandTotal,
            userId,
            customerName: booking.customerDetails?.name || "Customer",
            customerEmail: booking.customerDetails?.email || "",
            customerPhone: booking.customerDetails?.phone || "",
        });
        if (order?.order_id !== orderId ||
            typeof order.payment_session_id !== "string" ||
            !order.payment_session_id)
            throw new Error("Cashfree returned an invalid checkout order");
        // Persist the response only while this order is still current. Use the
        // gateway's expiry time when available, synchronizing both documents.
        const gatewayExpiry = new Date(order.order_expiry_time ?? "");
        const expiry = !Number.isNaN(+gatewayExpiry) ? gatewayExpiry : booking.paymentExpiresAt;
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const updated = await Booking.updateOne({
                    _id: booking._id,
                    status: "PENDING_PAYMENT",
                    "payment.providerOrderId": orderId,
                    "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
                    "payment.reconciliationState": { $ne: "REVIEW_REQUIRED" },
                }, {
                    $set: {
                        "payment.paymentSessionId": order.payment_session_id,
                        paymentExpiresAt: expiry,
                    },
                }, { session });
                if (updated.matchedCount) {
                    const linkedCart = await Cart.updateOne({ _id: booking.cartId, status: "CHECKOUT_PENDING", activeBookingId: booking._id }, { $set: { checkoutExpiresAt: expiry } }, { session });
                    if (!linkedCart.matchedCount)
                        throw new HttpError(409, "Checkout cart changed during payment setup");
                }
            });
        }
        finally {
            await session.endSession();
        }
        if (typeof order.order_status === "string" && order.order_status !== "ACTIVE") {
            await this.reconcileBookingPayment(bookingId);
        }
        const latest = await Booking.findById(bookingId)
            .select("status payment paymentExpiresAt")
            .lean();
        if (latest?.payment.status === "PAID")
            return { paymentCompleted: true };
        if (!latest ||
            latest.status !== "PENDING_PAYMENT" ||
            latest.payment.providerOrderId !== orderId ||
            latest.payment.reconciliationState === "REVIEW_REQUIRED" ||
            !latest.paymentExpiresAt ||
            latest.paymentExpiresAt <= new Date())
            throw new HttpError(409, "Checkout is no longer active");
        await this.invalidateBookingCache(bookingId);
        return {
            orderId,
            paymentSessionId: order.payment_session_id,
            reusedPaymentSession: false,
        };
    }
    static async retryPayment(bookingId, userId) {
        if (!Types.ObjectId.isValid(bookingId) || !Types.ObjectId.isValid(userId))
            throw new HttpError(400, "Invalid booking or user ID");
        let booking = await Booking.findOne({ _id: bookingId, userId, isDeleted: false });
        if (!booking)
            throw new HttpError(404, "Booking not found");
        if (!["PENDING_PAYMENT", "EXPIRED"].includes(booking.status) ||
            !isUnpaid(booking.payment.status))
            throw new HttpError(409, "Booking cannot be retried");
        if (booking.payment.providerOrderId ||
            booking.status === "EXPIRED" ||
            (booking.paymentExpiresAt && booking.paymentExpiresAt <= new Date())) {
            const reconciliation = await this.reconcileBookingPayment(bookingId);
            if (reconciliation.outcome === "ERROR" && booking.payment.paymentSessionId)
                throw new HttpError(503, "Payment verification temporarily unavailable; retry shortly");
            if (reconciliation.outcome === "WAITING" &&
                "providerStatus" in reconciliation &&
                reconciliation.providerStatus !== "ACTIVE")
                throw new HttpError(409, "Cashfree payment is still being verified");
            booking = await Booking.findOne({ _id: bookingId, userId, isDeleted: false });
            if (!booking)
                throw new HttpError(404, "Booking not found");
        }
        if (booking.payment.status === "PAID")
            throw new HttpError(409, "Booking already paid");
        if (booking.status === "EXPIRED" && booking.payment.reconciliationState === "CLOSED") {
            // Use the same validated checkout path (and existing unpaid booking
            // reference). Do not create a new gateway order from a stale snapshot.
            const { default: CartService } = await import("./cart.service.js");
            const checkout = await CartService.checkoutCart(userId, booking.cartId.toString());
            return {
                ...checkout,
                orderId: checkout.providerOrderId,
                paymentSessionId: checkout.paymentSessionId,
            };
        }
        return this.ensureCheckoutPaymentOrder(bookingId, userId);
    }
    static async getPaymentStatus(cartId, userId) {
        if (!Types.ObjectId.isValid(cartId) || !Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid cart or user ID");
        }
        const cart = await Cart.findOne({ _id: cartId, userId });
        if (!cart)
            return { hasPendingPayment: false, paymentStatus: null, bookingStatus: null };
        let booking = cart.activeBookingId
            ? await Booking.findOne({ _id: cart.activeBookingId, userId, isDeleted: false })
            : await Booking.findOne({ cartId: cart._id, userId, status: "EXPIRED", isDeleted: false });
        if (!booking)
            return { hasPendingPayment: false, paymentStatus: null, bookingStatus: null };
        let cashfreeStatus = null;
        if (booking.payment.providerOrderId &&
            booking.status === "PENDING_PAYMENT" &&
            isUnpaid(booking.payment.status)) {
            try {
                const order = await CashfreeService.getOrder(booking.payment.providerOrderId);
                cashfreeStatus = typeof order?.order_status === "string" ? order.order_status : "UNKNOWN";
                if (cashfreeStatus !== "ACTIVE" ||
                    (booking.paymentExpiresAt && booking.paymentExpiresAt <= new Date())) {
                    await this.reconcileBookingPayment(booking._id.toString());
                    booking = (await Booking.findById(booking._id)) ?? booking;
                }
            }
            catch {
                cashfreeStatus = "UNKNOWN";
            }
        }
        else if (booking.payment.status === "PAID")
            cashfreeStatus = "PAID";
        else if (booking.payment.reconciliationState === "CLOSED")
            cashfreeStatus = "EXPIRED";
        const reviewRequired = booking.payment.reconciliationState === "REVIEW_REQUIRED";
        const hasPending = booking.status === "PENDING_PAYMENT" && isUnpaid(booking.payment.status);
        const canRetry = !reviewRequired &&
            isUnpaid(booking.payment.status) &&
            ((booking.status === "EXPIRED" && booking.payment.reconciliationState === "CLOSED") ||
                (hasPending &&
                    (cashfreeStatus === "ACTIVE" || !booking.payment.providerOrderId) &&
                    !!booking.paymentExpiresAt &&
                    booking.paymentExpiresAt > new Date()));
        return {
            hasPendingPayment: hasPending,
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            bookingStatus: booking.status,
            paymentStatus: booking.payment.status,
            cashfreeOrderStatus: cashfreeStatus,
            totalAmount: booking.pricing.grandTotal,
            canRetry,
            reconciliationState: booking.payment.reconciliationState ?? null,
            paymentSessionId: hasPending && !reviewRequired && cashfreeStatus === "ACTIVE"
                ? booking.payment.paymentSessionId
                : undefined,
        };
    }
    static async findBookings(params) {
        const { searchTerm, status, paymentStatus, userId, accessibleByUserId, bookingReference, fromDate, toDate, limit = 20, page = 1, sortBy = "createdAt", sortOrder = "desc", includeCoordinatorProfile = true, } = params;
        // Normalize pagination
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
        // Validate IDs before Redis lookup Invalid requests should not generate cache keys / cache entries.
        if (userId && !Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        if (accessibleByUserId && !Types.ObjectId.isValid(accessibleByUserId)) {
            throw new Error("Invalid accessible user ID");
        }
        // Normalize sorting
        const allowedSortFields = new Set([
            "createdAt",
            "updatedAt",
            "scheduledAt",
            "status",
            "bookingReference",
            "pricing.grandTotal",
            "payment.status",
        ]);
        const safeSortBy = allowedSortFields.has(sortBy) ? sortBy : "createdAt";
        //  Build Redis cache key  Use effective values rather than raw pagination / sorting values.
        const cacheKey = CacheKeys.bookingList({
            searchTerm,
            status,
            paymentStatus,
            userId,
            accessibleByUserId,
            bookingReference,
            fromDate,
            toDate,
            limit: safeLimit,
            page: safePage,
            sortBy: safeSortBy,
            sortOrder,
            includeCoordinatorProfile,
        });
        return RedisCacheService.getOrSet({
            key: cacheKey,
            ttlSeconds: CACHE_TTL_SECONDS.BOOKING_LIST,
            loader: async () => {
                try {
                    const skip = (safePage - 1) * safeLimit;
                    // Build booking query
                    const andConditions = [];
                    const query = { isDeleted: false };
                    // Booking status
                    if (status) {
                        query.status = status;
                    }
                    // Payment status
                    if (paymentStatus) {
                        query["payment.status"] = paymentStatus;
                    }
                    // Exact owner
                    if (userId) {
                        query.userId = new Types.ObjectId(userId);
                    }
                    // User can access booking either as purchaser/owner or beneficiary.
                    if (accessibleByUserId) {
                        const userObjectId = new Types.ObjectId(accessibleByUserId);
                        andConditions.push({
                            $or: [{ userId: userObjectId }, { beneficiaryUserId: userObjectId }],
                        });
                    }
                    // Exact booking reference
                    if (bookingReference) {
                        query.bookingReference = bookingReference;
                    }
                    //  Created date filter
                    if (fromDate || toDate) {
                        query.createdAt = {};
                        if (fromDate) {
                            query.createdAt.$gte = new Date(fromDate);
                        }
                        if (toDate) {
                            query.createdAt.$lte = new Date(toDate);
                        }
                    }
                    //  Search  Search booking reference and customer information.
                    const searchFilter = this.buildBookingSearchFilter(searchTerm);
                    if (searchFilter) {
                        andConditions.push(searchFilter);
                    }
                    if (andConditions.length > 0) {
                        query.$and = andConditions;
                    }
                    //  Sorting
                    const sortCriteria = {};
                    sortCriteria[safeSortBy] = sortOrder === "asc" ? 1 : -1;
                    // Stable secondary sorting.
                    if (safeSortBy !== "createdAt") {
                        sortCriteria.createdAt = -1;
                    }
                    sortCriteria._id = -1;
                    // Build Mongo query
                    let bookingQuery = Booking.find(query)
                        .populate("userId", "fullName email phoneNumber")
                        .populate("cartId", "totalAmount status");
                    // Coordinator population is optional because some APIs don't require all coordinator profile details.
                    if (includeCoordinatorProfile) {
                        bookingQuery = bookingQuery
                            .populate({
                            path: "assignment.assignedCoordinatorId",
                            select: {
                                fullName: 1,
                                profileImage: 1,
                                phoneNumber: 1,
                                gender: 1,
                                caste: 1,
                                gotra: 1,
                                userReference: 1,
                                "coordinatorProfile.averageRating": 1,
                                "coordinatorProfile.totalRatings": 1,
                                "coordinatorProfile.totalCompletedBookings": 1,
                                "coordinatorProfile.availabilityStatus": 1,
                            },
                        })
                            .populate({
                            path: "assignment.requests.coordinatorId",
                            select: {
                                fullName: 1,
                                profileImage: 1,
                                phoneNumber: 1,
                                gender: 1,
                                caste: 1,
                                gotra: 1,
                                userReference: 1,
                                "coordinatorProfile.averageRating": 1,
                                "coordinatorProfile.totalRatings": 1,
                                "coordinatorProfile.totalCompletedBookings": 1,
                                "coordinatorProfile.availabilityStatus": 1,
                            },
                        });
                    }
                    //  Execute list + count concurrently
                    const [data, total] = await Promise.all([
                        bookingQuery.sort(sortCriteria).skip(skip).limit(safeLimit).lean(),
                        Booking.countDocuments(query),
                    ]);
                    //  Format booking response
                    const formattedData = data.map((booking) => {
                        const assignment = booking.assignment;
                        const assignedCoordinator = assignment?.assignedCoordinatorId;
                        // Determine whether Mongoose populated the coordinator.
                        const isAssignedCoordinatorPopulated = includeCoordinatorProfile &&
                            assignedCoordinator &&
                            typeof assignedCoordinator === "object" &&
                            "_id" in assignedCoordinator;
                        // Keep assignedCoordinatorId as actual ObjectId.
                        const assignedCoordinatorId = isAssignedCoordinatorPopulated
                            ? assignedCoordinator._id
                            : (assignedCoordinator ?? null);
                        // Build coordinator profile only when populated.
                        const coordinator = isAssignedCoordinatorPopulated
                            ? {
                                coordinatorId: assignedCoordinator._id,
                                fullName: assignedCoordinator.fullName,
                                profileImage: assignedCoordinator.profileImage,
                                phoneNumber: assignedCoordinator.phoneNumber,
                                gender: assignedCoordinator.gender,
                                userReference: assignedCoordinator.userReference,
                                caste: assignedCoordinator.caste,
                                gotra: assignedCoordinator.gotra,
                                rating: {
                                    averageRating: assignedCoordinator.coordinatorProfile?.averageRating ?? 0,
                                    totalRatings: assignedCoordinator.coordinatorProfile?.totalRatings ?? 0,
                                },
                                experience: {
                                    totalCompletedBookings: assignedCoordinator.coordinatorProfile?.totalCompletedBookings ?? 0,
                                },
                                availabilityStatus: assignedCoordinator.coordinatorProfile?.availabilityStatus,
                            }
                            : null;
                        // Format coordinator requests.
                        const coordinatorRequests = assignment?.requests?.map((request) => {
                            const requestedCoordinator = request.coordinatorId;
                            const isRequestedCoordinatorPopulated = includeCoordinatorProfile &&
                                requestedCoordinator &&
                                typeof requestedCoordinator === "object" &&
                                "_id" in requestedCoordinator;
                            const requestedCoordinatorId = isRequestedCoordinatorPopulated
                                ? requestedCoordinator._id
                                : (requestedCoordinator ?? null);
                            return {
                                requestId: request._id,
                                coordinatorId: requestedCoordinatorId,
                                status: request.status,
                                assignmentType: request.assignmentType,
                                requestedAt: request.requestedAt,
                                responseDeadlineAt: request.responseDeadlineAt,
                                respondedAt: request.respondedAt,
                                rejectionReason: request.rejectionReason,
                                coordinator: isRequestedCoordinatorPopulated
                                    ? {
                                        coordinatorId: requestedCoordinator._id,
                                        fullName: requestedCoordinator.fullName,
                                        profileImage: requestedCoordinator.profileImage,
                                        phoneNumber: requestedCoordinator.phoneNumber,
                                        gender: requestedCoordinator.gender,
                                        userReference: requestedCoordinator.userReference,
                                        caste: requestedCoordinator.caste,
                                        gotra: requestedCoordinator.gotra,
                                        rating: {
                                            averageRating: requestedCoordinator.coordinatorProfile?.averageRating ?? 0,
                                            totalRatings: requestedCoordinator.coordinatorProfile?.totalRatings ?? 0,
                                        },
                                        experience: {
                                            totalCompletedBookings: requestedCoordinator.coordinatorProfile?.totalCompletedBookings ?? 0,
                                        },
                                        availabilityStatus: requestedCoordinator.coordinatorProfile?.availabilityStatus,
                                    }
                                    : null,
                            };
                        }) ?? [];
                        // Remove original assignment so we can rebuild it with normalized coordinator values.
                        const { assignment: _assignment, ...bookingData } = booking;
                        return {
                            ...bookingData,
                            assignment: assignment
                                ? { ...assignment, assignedCoordinatorId, requests: coordinatorRequests }
                                : null,
                            coordinator: includeCoordinatorProfile ? coordinator : null,
                        };
                    });
                    return {
                        data: formattedData,
                        total,
                        page: safePage,
                        totalPages: Math.ceil(total / safeLimit),
                    };
                }
                catch (error) {
                    throw new Error(`Booking fetch failed: ${error.message}`);
                }
            },
        });
    }
    static async getBookingById(bookingId) {
        if (!bookingId) {
            throw new Error("Booking ID is required");
        }
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        return RedisCacheService.getOrSet({
            key: CacheKeys.bookingDetail(bookingId),
            ttlSeconds: CACHE_TTL_SECONDS.BOOKING_DETAIL,
            loader: async () => {
                const booking = await Booking.findById(bookingId)
                    .populate("userId", "fullName email phoneNumber")
                    .populate("assignment.assignedCoordinatorId", "fullName email phoneNumber")
                    .lean();
                if (!booking) {
                    throw new Error("Booking not found");
                }
                return {
                    bookingId: booking._id,
                    userId: booking.userId,
                    beneficiaryUserId: booking.beneficiaryUserId,
                    bookingReference: booking.bookingReference,
                    status: booking.status,
                    bookedBy: booking.bookedBy,
                    bookingFor: booking.bookingFor,
                    customerDetails: booking.customerDetails,
                    pricing: {
                        baseAmount: booking.pricing.baseAmount,
                        addonAmount: booking.pricing.addonAmount,
                        subtotal: booking.pricing.subtotal,
                        couponId: booking.pricing.couponId,
                        couponCode: booking.pricing.couponCode,
                        discountAmount: booking.pricing.discountAmount,
                        commissionPercentage: booking.pricing.commissionPercentage,
                        commissionBaseAmount: booking.pricing.commissionBaseAmount,
                        commissionAmount: booking.pricing.commissionAmount,
                        coordinatorPayableAmount: booking.pricing.coordinatorPayableAmount,
                        taxSummary: booking.pricing.taxSummary,
                        grandTotal: booking.pricing.grandTotal,
                    },
                    payment: {
                        status: booking.payment.status,
                        method: booking.payment.paymentMethod,
                        gateway: booking.payment.gateway,
                        amountPaid: booking.payment.amountPaid,
                        refundAmount: booking.payment.refundAmount,
                        currency: booking.payment.currency,
                        providerOrderId: booking.payment.providerOrderId,
                        providerPaymentId: booking.payment.providerPaymentId,
                        paymentSessionId: booking.payment.paymentSessionId,
                        paidAt: booking.payment.paidAt,
                        refundedAt: booking.payment.refundedAt,
                        failureReason: booking.payment.failureReason,
                        refunds: booking.payment.refunds,
                    },
                    entries: booking.entries,
                    coordinatorSettlement: booking.coordinatorSettlement,
                    tierSnapshot: booking.tierSnapshot,
                    locationSnapshot: booking.locationSnapshot,
                    scheduledAt: booking.scheduledAt,
                    completedAt: booking.completedAt,
                    notes: booking.notes,
                    assignment: booking.assignment,
                    cancellation: booking.cancellation,
                    execution: booking.execution,
                    rescheduleHistory: booking.rescheduleHistory,
                    createdAt: booking.createdAt,
                    updatedAt: booking.updatedAt,
                };
            },
        });
    }
    static async getBookingStats(params) {
        try {
            const { userId, role, startDate, endDate } = params;
            const match = { isDeleted: false };
            // Coordinator sees only their assigned bookings
            if (role === Role.COORDINATOR) {
                if (!Types.ObjectId.isValid(userId)) {
                    throw new Error("Invalid coordinator ID");
                }
                match["assignment.assignedCoordinatorId"] = new Types.ObjectId(userId);
            }
            // Date filtering
            if (startDate || endDate) {
                match.createdAt = {};
                if (startDate) {
                    const start = new Date(startDate);
                    start.setHours(0, 0, 0, 0);
                    match.createdAt.$gte = start;
                }
                if (endDate) {
                    const end = new Date(endDate);
                    end.setHours(23, 59, 59, 999);
                    match.createdAt.$lte = end;
                }
            }
            if (match.createdAt?.$gte &&
                match.createdAt?.$lte &&
                match.createdAt.$gte > match.createdAt.$lte) {
                throw new Error("startDate cannot be greater than endDate");
            }
            const [bookingStats, paymentStats, revenueStats] = await Promise.all([
                Booking.aggregate([
                    { $match: match },
                    {
                        $group: {
                            _id: "$status",
                            count: { $sum: 1 },
                        },
                    },
                ]),
                Booking.aggregate([
                    { $match: match },
                    {
                        $group: {
                            _id: "$payment.status",
                            count: { $sum: 1 },
                        },
                    },
                ]),
                Booking.aggregate([
                    { $match: match },
                    {
                        $group: {
                            _id: null,
                            totalRevenue: {
                                $sum: {
                                    $cond: [{ $eq: ["$payment.status", "PAID"] }, "$pricing.grandTotal", 0],
                                },
                            },
                            refundedAmount: {
                                $sum: { $ifNull: ["$payment.refundAmount", 0] },
                            },
                        },
                    },
                ]),
            ]);
            const bookingMap = Object.fromEntries(bookingStats.map((item) => [item._id, item.count]));
            const paymentMap = Object.fromEntries(paymentStats.map((item) => [item._id, item.count]));
            return {
                totalBookings: Object.values(bookingMap).reduce((sum, count) => sum + count, 0),
                pendingPaymentBookings: bookingMap.PENDING_PAYMENT || 0,
                confirmedBookings: bookingMap.CONFIRMED || 0,
                assignmentPendingBookings: bookingMap.ASSIGNMENT_PENDING || 0,
                assignedBookings: bookingMap.ASSIGNED || 0,
                inProgressBookings: bookingMap.IN_PROGRESS || 0,
                completedBookings: bookingMap.COMPLETED || 0,
                cancelledBookings: bookingMap.CANCELLED || 0,
                expiredBookings: bookingMap.EXPIRED || 0,
                pendingPayments: paymentMap.PENDING || 0,
                processingPayments: paymentMap.PROCESSING || 0,
                paidPayments: paymentMap.PAID || 0,
                failedPayments: paymentMap.FAILED || 0,
                refundedPayments: paymentMap.REFUNDED || 0,
                partialRefundPayments: paymentMap.PARTIAL_REFUND || 0,
                totalRevenue: revenueStats[0]?.totalRevenue || 0,
                refundedAmount: revenueStats[0]?.refundedAmount || 0,
            };
        }
        catch (error) {
            throw new Error(`Booking stats fetch failed: ${error.message}`);
        }
    }
    static async searchBookings(searchQuery) {
        const normalizedQuery = searchQuery.trim().toLowerCase();
        return await Booking.find({
            isDeleted: false,
            $or: [
                { "customerDetails.email": normalizedQuery },
                { "customerDetails.phone": normalizedQuery },
                { "cartSnapshot.customerDetails.email": normalizedQuery },
                { "cartSnapshot.customerDetails.phone": normalizedQuery },
            ],
        }).populate("userId", "fullName email phoneNumber");
    }
    static async updateBookingNotes(bookingId, notes, userId) {
        if (!bookingId) {
            throw new Error("Booking ID is required");
        }
        if (typeof notes !== "string") {
            throw new Error("Notes must be a string");
        }
        if (!Types.ObjectId.isValid(bookingId) || !Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid booking or user ID");
        }
        const booking = await Booking.findOne({ _id: bookingId, userId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.status === "COMPLETED" || booking.status === "CANCELLED") {
            throw new Error(`Cannot update notes for ${booking.status.toLowerCase()} booking`);
        }
        booking.notes = notes.trim();
        await booking.save();
        await this.invalidateBookingCache(bookingId);
        return { bookingId: booking._id, notes: booking.notes };
    }
    static async rescheduleBooking(params) {
        const { bookingId, scheduledAt, reason, userId, role } = params;
        if (!bookingId) {
            throw new Error("Booking ID is required");
        }
        if (!scheduledAt) {
            throw new Error("New scheduled date is required");
        }
        if (!reason?.trim()) {
            throw new Error("Reschedule reason is required");
        }
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        const isOwner = booking.userId?.toString() === userId;
        const isAdmin = role === "ADMIN" || role === "SUBADMIN";
        if (!isOwner && !isAdmin) {
            throw new Error("You are not authorized to reschedule this booking");
        }
        if (!["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"].includes(booking.status)) {
            throw new Error(`Cannot reschedule booking with status ${booking.status}`);
        }
        if (booking.payment.status !== "PAID") {
            throw new Error("Only paid bookings can be rescheduled");
        }
        if (booking.execution?.startedAt ||
            booking.status === "IN_PROGRESS" ||
            (booking.scheduledAt && booking.scheduledAt <= new Date())) {
            throw new Error("Booking cannot be rescheduled after execution has started");
        }
        const activeReassignment = booking.assignment?.reassignment;
        if (activeReassignment &&
            ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"].includes(activeReassignment.status)) {
            throw new Error("Booking cannot be rescheduled while reassignment is in progress");
        }
        if (booking.assignment?.pendingReschedule)
            throw new Error("A reschedule request is already pending; cancel it first");
        const newSchedule = new Date(scheduledAt);
        if (Number.isNaN(newSchedule.getTime())) {
            throw new Error("Invalid scheduled date");
        }
        const now = new Date();
        if (newSchedule <= now) {
            throw new Error("Scheduled date must be in the future");
        }
        if (booking.scheduledAt && booking.scheduledAt.getTime() === newSchedule.getTime()) {
            throw new Error("New scheduled date must be different from current schedule");
        }
        // CHECK CURRENT ASSIGNED COORDINATOR If this booking already has an accepted coordinator, first check whether that SAME coordinator can continue with the booking on the requested new date. If yes: - keep the same coordinator - immediately commit the new date - do NOT send another assignment request If no: - keep current booking/date/assignment unchanged - return requiresCoordinatorChange = true - frontend can fetch coordinators for the new date
        const coordinatorId = booking.assignment?.assignedCoordinatorId;
        if (booking.status === "ASSIGNED" && coordinatorId) {
            const coordinator = await User.findById(coordinatorId)
                .select({
                role: 1,
                isActive: 1,
                isDocumentVerified: 1,
                fullName: 1,
                profileImage: 1,
                userReference: 1,
                "coordinatorProfile.approvalStatus": 1,
                "coordinatorProfile.availabilityStatus": 1,
                "coordinatorProfile.unavailableDates": 1,
                "coordinatorProfile.averageRating": 1,
                "coordinatorProfile.totalRatings": 1,
                "coordinatorProfile.totalCompletedBookings": 1,
                "coordinatorProfile.maxDailyBookings": 1,
                "coordinatorProfile.serviceableLocations": 1,
            })
                .lean();
            if (!coordinator) {
                throw new Error("Assigned coordinator not found");
            }
            const { startOfDay: unavailableStart, endOfDay: unavailableEnd } = this.getUnavailableDateRange(newSchedule);
            const coordinatorUnavailableOnDate = (coordinator.coordinatorProfile?.unavailableDates ?? []).some((unavailableDate) => {
                const date = new Date(unavailableDate);
                return date >= unavailableStart && date < unavailableEnd;
            });
            // Coordinator must still be eligible to handle bookings.
            const coordinatorOperationallyAvailable = coordinator.role === "COORDINATOR" &&
                coordinator.isActive === true &&
                coordinator.isDocumentVerified === true &&
                coordinator.coordinatorProfile?.approvalStatus === "APPROVED" &&
                coordinator.coordinatorProfile?.availabilityStatus === "AVAILABLE" &&
                !coordinatorUnavailableOnDate &&
                this.getBookingLocationIds(booking).every((id) => coordinator.coordinatorProfile?.serviceableLocations?.some((loc) => String(loc.locationId) === String(id)));
            // Check daily booking capacity on the requested NEW schedule date.
            let hasScheduleCapacity = false;
            if (coordinatorOperationallyAvailable) {
                hasScheduleCapacity = await this.hasCoordinatorCapacity(booking, coordinator, newSchedule);
            }
            const coordinatorAvailable = coordinatorOperationallyAvailable && hasScheduleCapacity;
            // Current coordinator cannot currently serve the requested date. IMPORTANT: We do NOT: - change scheduledAt - remove current coordinator - change old ACCEPTED request - create pendingReschedule yet Nothing changes until the customer actually chooses a replacement.
            if (!coordinatorAvailable) {
                return {
                    rescheduled: false,
                    requiresCoordinatorChange: true,
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    bookingStatus: booking.status,
                    currentScheduledAt: booking.scheduledAt,
                    requestedScheduledAt: newSchedule,
                    reason: reason.trim(),
                    currentCoordinator: {
                        coordinatorId: coordinator._id,
                        fullName: coordinator.fullName,
                        profileImage: coordinator.profileImage,
                        userReference: coordinator.userReference,
                        availabilityStatus: coordinator.coordinatorProfile?.availabilityStatus,
                        rating: {
                            averageRating: coordinator.coordinatorProfile?.averageRating ?? 0,
                            totalRatings: coordinator.coordinatorProfile?.totalRatings ?? 0,
                        },
                        experience: {
                            totalCompletedBookings: coordinator.coordinatorProfile?.totalCompletedBookings ?? 0,
                        },
                    },
                    message: "Current coordinator is not available on the selected date. Please select another coordinator.",
                };
            }
            // If execution reaches here: SAME coordinator is still: - COORDINATOR - active - document verified - approved - AVAILABLE - under booking capacity Therefore we simply retain the existing accepted coordinator. No assignment request is required.
        }
        // COMMIT RESCHEDULE Reaches here when: 1. Existing coordinator is available,    so we retain them automatically. OR 2. Booking does not currently have    an accepted coordinator.
        const previousScheduledAt = booking.scheduledAt;
        this.closePending(booking, "RESCHEDULE_COORDINATOR_CHANGE", now);
        if (booking.assignment) {
            booking.assignment.currentRound = (booking.assignment.currentRound ?? 1) + 1;
            if (coordinatorId && booking.status === "ASSIGNED") {
                const accepted = [...booking.assignment.requests]
                    .reverse()
                    .find((r) => r.status === "ACCEPTED" && String(r.coordinatorId) === String(coordinatorId));
                if (accepted) {
                    // Keep old request as history; new date has its own accepted record.
                    accepted.status = "SUPERSEDED";
                    accepted.closureReason = "RESCHEDULE_COORDINATOR_CHANGE";
                    booking.assignment.requests.push({
                        coordinatorId,
                        status: "ACCEPTED",
                        assignmentRound: booking.assignment.currentRound,
                        assignmentType: "MANUAL",
                        requestedAt: now,
                        respondedAt: now,
                        responseDeadlineAt: now,
                        scheduledAt: newSchedule,
                        requestedBy: new Types.ObjectId(userId),
                    });
                }
            }
            else {
                booking.assignment.status = "PENDING_SELECTION";
                booking.assignment.assignmentExpiresAt = cappedDeadline(now, newSchedule, bookingPolicy.selectionMs);
                booking.status = "CONFIRMED";
            }
            booking.set("assignment.responseDeadlineAt", undefined);
        }
        booking.scheduledAt = newSchedule;
        booking.set("lifecycleReview", undefined);
        booking.rescheduleHistory ??= [];
        const rescheduleEntry = {
            newScheduledAt: newSchedule,
            reason: reason.trim(),
            rescheduledBy: new Types.ObjectId(userId),
            rescheduledByRole: role,
            rescheduledAt: now,
        };
        if (previousScheduledAt) {
            rescheduleEntry.previousScheduledAt = previousScheduledAt;
        }
        booking.rescheduleHistory.push(rescheduleEntry);
        await mongoose.connection.transaction(async (session) => {
            if (coordinatorId &&
                booking.status === "ASSIGNED" &&
                !(await this.lockCoordinatorCapacity(booking, coordinatorId, newSchedule, session)))
                throw new HttpError(409, "Coordinator capacity changed; select another coordinator");
            await booking.save({ session });
            if (booking.userId) {
                await OutboxService.createEvent({
                    eventId: `BOOKING.RESCHEDULED:${booking._id.toString()}:${booking.assignment?.currentRound ?? 1}:${newSchedule.getTime()}`,
                    eventType: DOMAIN_EVENTS.BOOKING_RESCHEDULED,
                    aggregateType: "BOOKING",
                    aggregateId: booking._id.toString(),
                    payload: {
                        bookingId: booking._id.toString(),
                        bookingReference: booking.bookingReference,
                        userId: booking.userId.toString(),
                        coordinatorId: booking.assignment?.assignedCoordinatorId?.toString() ?? null,
                        previousScheduledAt: previousScheduledAt ?? null,
                        scheduledAt: newSchedule,
                        reason: reason.trim(),
                    },
                    session,
                });
            }
        });
        await this.invalidateBookingCache(bookingId);
        return {
            rescheduled: true,
            requiresCoordinatorChange: false,
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            previousScheduledAt,
            scheduledAt: booking.scheduledAt,
            bookingStatus: booking.status,
            coordinatorId: booking.assignment?.assignedCoordinatorId ?? null,
            rescheduledAt: now,
            message: coordinatorId
                ? "Booking rescheduled successfully. Existing coordinator remains assigned for the selected date."
                : "Booking rescheduled successfully.",
        };
    }
    static async updateBookingStatus(bookingId, status, userId, role, reason) {
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        // Payment-owned transitions must never bypass Cashfree verification.
        if (status === "PENDING_PAYMENT")
            throw new HttpError(409, "Use the verified payment retry flow to reopen checkout");
        if (status === "EXPIRED") {
            const before = await Booking.findOne({ _id: bookingId, isDeleted: false });
            if (!before)
                throw new HttpError(404, "Booking not found");
            if (before.status !== "PENDING_PAYMENT" ||
                !before.paymentExpiresAt ||
                before.paymentExpiresAt > new Date())
                throw new HttpError(409, "Only a due pending checkout can expire");
            const previousStatus = before.status;
            await this.reconcileBookingPayment(bookingId);
            const after = await Booking.findOne({ _id: bookingId, isDeleted: false });
            if (!after)
                throw new HttpError(404, "Booking not found");
            if (after.status !== "EXPIRED" || after.payment.reconciliationState !== "CLOSED")
                throw new HttpError(409, "Payment has not been verified as unpaid and closed");
            return {
                bookingId: after._id,
                bookingReference: after.bookingReference,
                previousStatus,
                currentStatus: after.status,
                paymentStatus: after.payment.status,
                ...(after.assignment?.status ? { assignmentStatus: after.assignment.status } : {}),
                ...(after.execution?.stage ? { executionStage: after.execution.stage } : {}),
            };
        }
        if (["ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(status))
            throw new HttpError(409, "Use the coordinator acceptance, arrival, OTP and proof-based execution endpoints");
        const session = await mongoose.startSession();
        let result;
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking) {
                    throw new Error("Booking not found");
                }
                if (status === "CANCELLED") {
                    if ((role === Role.USER && String(booking.userId) !== userId) ||
                        (role === Role.COORDINATOR &&
                            String(booking.assignment?.assignedCoordinatorId) !== userId) ||
                        ![Role.USER, Role.COORDINATOR, Role.ADMIN].includes(role))
                        throw new HttpError(403, "You are not authorized to cancel this booking");
                    if (booking.execution?.startedAt)
                        throw new HttpError(409, "Started bookings require support review");
                    if (booking.status === "CANCELLED") {
                        result = {
                            bookingId: booking._id,
                            bookingReference: booking.bookingReference,
                            previousStatus: booking.status,
                            currentStatus: booking.status,
                            paymentStatus: booking.payment.status,
                        };
                        return;
                    }
                }
                else {
                    // Generic status updates may not invalidate a live assigned coordinator or a handover.
                    if (booking.assignment?.assignedCoordinatorId ||
                        booking.assignment?.pendingReschedule ||
                        activeHandover(booking.assignment?.reassignment))
                        throw new HttpError(409, "Use reassignment or reschedule workflow");
                }
                const previousStatus = booking.status;
                const allowedTransitions = STATUS_TRANSITIONS[booking.status];
                if (!allowedTransitions.includes(status)) {
                    throw new Error(`Cannot change booking from ${booking.status} to ${status}`);
                }
                // Booking cannot progress unless payment is completed.
                if (["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(status) &&
                    booking.payment.status !== "PAID") {
                    throw new Error("Booking payment must be PAID before progressing");
                }
                const now = new Date();
                const ensureAssignment = () => {
                    if (!booking.assignment) {
                        booking.assignment = { status: "NOT_STARTED", currentRound: 1, requests: [] };
                    }
                    booking.assignment.requests ??= [];
                    return booking.assignment;
                };
                switch (status) {
                    case "CONFIRMED": {
                        booking.status = "CONFIRMED";
                        const assignment = ensureAssignment();
                        this.closePending(booking, "SYSTEM_CANCELLED", now);
                        assignment.currentRound = (assignment.currentRound ?? 1) + 1;
                        assignment.status = "PENDING_SELECTION";
                        if (booking.scheduledAt && booking.scheduledAt > now)
                            assignment.assignmentExpiresAt = cappedDeadline(now, booking.scheduledAt, bookingPolicy.selectionMs);
                        break;
                    }
                    case "ASSIGNMENT_PENDING": {
                        if (booking.assignment?.assignedCoordinatorId)
                            throw new HttpError(409, "Use the reassignment workflow");
                        booking.status = "ASSIGNMENT_PENDING";
                        const assignment = ensureAssignment();
                        assignment.status = assignment.assignedCoordinatorId
                            ? "PENDING_RESPONSE"
                            : "PENDING_SELECTION";
                        break;
                    }
                    case "CANCELLED": {
                        const normalizedReason = reason?.trim();
                        if (!normalizedReason) {
                            throw new Error("Cancellation reason required");
                        }
                        booking.status = "CANCELLED";
                        this.clearHandover(booking, "Booking cancelled", now);
                        if (booking.assignment)
                            booking.assignment.status = "REJECTED";
                        for (const request of booking.assignment?.requests ?? []) {
                            if (request.status === "ACCEPTED") {
                                request.status = "CANCELLED";
                                request.closureReason = "USER_CANCELLED";
                            }
                        }
                        // Preserve payer/assigned coordinator for refund + cancellation history.
                        // Payment reconciliation owns any still-open Cashfree order and cart lock.
                        if (isUnpaid(booking.payment.status))
                            booking.payment.nextReconciliationAt = now;
                        await ChatConversationService.closeForBooking({ bookingId, session });
                        booking.cancellation = {
                            reason: normalizedReason,
                            cancelledAt: now,
                            cancelledBy: new Types.ObjectId(userId),
                            cancelledByRole: role,
                            refundPercentage: booking.cancellation?.refundPercentage ?? 0,
                            refundAmount: booking.cancellation?.refundAmount ?? 0,
                        };
                        break;
                    }
                }
                // Save booking only once. For COMPLETED this means: Booking completion + wallet credit + coordinator settlement + coordinator statistics are all inside the SAME transaction.
                await booking.save({ session });
                // Domain events
                if (booking.userId) {
                    if (status === "CONFIRMED") {
                        await OutboxService.createEvent({
                            eventId: `BOOKING.CONFIRMED:${booking._id.toString()}:${booking.assignment?.currentRound ?? 1}`,
                            eventType: DOMAIN_EVENTS.BOOKING_CONFIRMED,
                            aggregateType: "BOOKING",
                            aggregateId: booking._id.toString(),
                            payload: {
                                bookingId: booking._id.toString(),
                                bookingReference: booking.bookingReference,
                                userId: booking.userId.toString(),
                                scheduledAt: booking.scheduledAt ?? null,
                            },
                            session,
                        });
                    }
                    if (status === "CANCELLED") {
                        await OutboxService.createEvent({
                            eventId: `BOOKING.CANCELLED:${booking._id.toString()}`,
                            eventType: DOMAIN_EVENTS.BOOKING_CANCELLED,
                            aggregateType: "BOOKING",
                            aggregateId: booking._id.toString(),
                            payload: {
                                bookingId: booking._id.toString(),
                                bookingReference: booking.bookingReference,
                                userId: booking.userId.toString(),
                                coordinatorId: booking.assignment?.assignedCoordinatorId?.toString() ?? null,
                                reason: booking.cancellation?.reason ?? reason ?? "Booking cancelled",
                            },
                            session,
                        });
                    }
                }
                result = {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    previousStatus,
                    currentStatus: booking.status,
                    paymentStatus: booking.payment.status,
                    ...(booking.assignment?.status ? { assignmentStatus: booking.assignment.status } : {}),
                    ...(booking.execution?.stage ? { executionStage: booking.execution.stage } : {}),
                };
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        return result;
    }
    static async resolveBookingReview(input) {
        const { bookingId, actorId, action, reason, idempotencyKey } = input;
        if (!Types.ObjectId.isValid(bookingId) ||
            !Types.ObjectId.isValid(actorId) ||
            !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey) ||
            typeof reason !== "string" ||
            !reason.trim() ||
            reason.length > 500)
            throw new HttpError(400, "Invalid booking resolution input");
        const finance = ["APPROVE_SETTLEMENT", "REVERSE_SETTLEMENT", "APPROVE_REFUND"].includes(action);
        const id = crypto
            .createHash("sha256")
            .update(bookingId.toLowerCase() + ":" + idempotencyKey)
            .digest("hex");
        const fingerprint = crypto
            .createHash("sha256")
            .update(JSON.stringify([
            actorId,
            action,
            reason,
            input.expectedFlaggedAt,
            input.scheduledAt,
            input.amount,
        ]))
            .digest("hex");
        const session = await mongoose.startSession();
        let released = [];
        try {
            const result = await session.withTransaction(async () => {
                released = [];
                const prior = await BookingResolution.findById(id).session(session);
                if (prior && prior.fingerprint !== fingerprint)
                    throw new HttpError(409, "Resolution idempotency conflict");
                if (prior?.status === "RESOLVED")
                    return prior;
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking)
                    throw new HttpError(404, "Booking not found");
                if (!["PAID", "PARTIAL_REFUND", "REFUNDED"].includes(booking.payment.status))
                    throw new HttpError(409, "Booking payment not verified");
                const now = new Date();
                const terminal = ["COMPLETED", "CANCELLED"].includes(booking.status);
                const settlement = booking.coordinatorSettlement;
                const pendingReversal = await BookingResolution.exists({
                    bookingId: booking._id,
                    status: "PENDING_FUNDS",
                    _id: { $ne: id },
                }).session(session);
                if (pendingReversal)
                    throw new HttpError(409, "Resolve the pending earning reversal first");
                if (action === "OPEN_DISPUTE") {
                    if (!terminal || booking.lifecycleReview?.flaggedAt)
                        throw new HttpError(409, "Only unflagged terminal bookings can open a dispute");
                    booking.lifecycleReview = { reason: "DISPUTE", flaggedAt: now };
                }
                else {
                    if (!booking.lifecycleReview?.flaggedAt ||
                        +booking.lifecycleReview.flaggedAt !== Date.parse(input.expectedFlaggedAt ?? ""))
                        throw new HttpError(409, "Review changed; refresh the booking");
                }
                let walletTransactionId;
                let status = "RESOLVED";
                if (action === "RESCHEDULE") {
                    if (booking.status !== "ASSIGNED" || booking.execution?.startedAt || !booking.assignment)
                        throw new HttpError(409, "Only an unstarted assigned booking can be rescheduled");
                    const date = new Date(input.scheduledAt ?? "");
                    if (!Number.isFinite(+date) || +date <= +now)
                        throw new HttpError(400, "Future schedule required");
                    const oldCoordinator = booking.assignment.assignedCoordinatorId?.toString();
                    const oldSchedule = booking.scheduledAt;
                    this.clearHandover(booking, reason, now);
                    for (const request of booking.assignment.requests ?? [])
                        if (request.status === "ACCEPTED") {
                            request.status = "SUPERSEDED";
                            request.closureReason = "RESCHEDULE_COORDINATOR_CHANGE";
                        }
                    this.clearAcceptedCoordinator(booking);
                    booking.assignment.currentRound = (booking.assignment.currentRound ?? 1) + 1;
                    booking.assignment.status = "PENDING_SELECTION";
                    booking.assignment.assignmentExpiresAt = cappedDeadline(now, date, bookingPolicy.selectionMs);
                    booking.status = "CONFIRMED";
                    booking.scheduledAt = date;
                    booking.rescheduleHistory ??= [];
                    booking.rescheduleHistory.push({
                        ...(oldSchedule ? { previousScheduledAt: oldSchedule } : {}),
                        newScheduledAt: date,
                        reason,
                        rescheduledBy: new Types.ObjectId(actorId),
                        rescheduledByRole: "ADMIN",
                        rescheduledAt: now,
                    });
                    booking.set("lifecycleReview", undefined);
                    await ChatConversationService.closeForBooking({ bookingId, session });
                    if (oldCoordinator) {
                        released.push(oldCoordinator);
                        await this.bookingNotice(booking, "RELEASED", "Your assignment was released by support.", session, oldCoordinator);
                    }
                    if (booking.userId)
                        await OutboxService.createEvent({
                            eventId: "BOOKING.RESCHEDULED:" +
                                bookingId +
                                ":" +
                                booking.assignment.currentRound +
                                ":" +
                                date.getTime(),
                            eventType: DOMAIN_EVENTS.BOOKING_RESCHEDULED,
                            aggregateType: "BOOKING",
                            aggregateId: bookingId,
                            payload: {
                                bookingId,
                                bookingReference: booking.bookingReference,
                                userId: String(booking.userId),
                                scheduledAt: date,
                                previousScheduledAt: oldSchedule ?? null,
                                reason,
                            },
                            session,
                        });
                }
                else if (action === "TERMINATE") {
                    if (!["ASSIGNED", "IN_PROGRESS"].includes(booking.status))
                        throw new HttpError(409, "Booking cannot be terminated");
                    const coordinatorId = booking.assignment?.assignedCoordinatorId;
                    this.clearHandover(booking, reason, now);
                    if (booking.assignment)
                        booking.assignment.status = "REJECTED";
                    for (const request of booking.assignment?.requests ?? []) {
                        if (request.status === "ACCEPTED") {
                            request.status = "CANCELLED";
                            request.closureReason = "SYSTEM_CANCELLED";
                        }
                    }
                    for (const service of booking.execution?.serviceExecutions ?? [])
                        if (["PENDING", "IN_PROGRESS"].includes(service.status))
                            service.status = "CANCELLED";
                    booking.status = "CANCELLED";
                    booking.cancellation = {
                        reason,
                        cancelledBy: new Types.ObjectId(actorId),
                        cancelledByRole: "ADMIN",
                        cancelledAt: now,
                    };
                    if (booking.execution?.startedAt && coordinatorId) {
                        booking.coordinatorSettlement = {
                            status: "NOT_CREDITED",
                            coordinatorId,
                            payableAmount: booking.pricing.coordinatorPayableAmount,
                        };
                    }
                    await ChatConversationService.closeForBooking({ bookingId, session });
                    if (coordinatorId)
                        released.push(String(coordinatorId));
                    if (booking.userId)
                        await OutboxService.createEvent({
                            eventId: "BOOKING.CANCELLED:" + bookingId,
                            eventType: DOMAIN_EVENTS.BOOKING_CANCELLED,
                            aggregateType: "BOOKING",
                            aggregateId: bookingId,
                            payload: {
                                bookingId,
                                bookingReference: booking.bookingReference,
                                userId: String(booking.userId),
                                coordinatorId: coordinatorId?.toString(),
                                reason,
                                cancelledAt: now,
                            },
                            session,
                        });
                }
                else if (action === "RESUME_EXECUTION") {
                    if (booking.status !== "IN_PROGRESS" ||
                        booking.lifecycleReview?.reason !== "STALLED_EXECUTION" ||
                        !booking.assignment?.assignedCoordinatorId ||
                        !(await User.exists({
                            _id: booking.assignment.assignedCoordinatorId,
                            role: Role.COORDINATOR,
                            isActive: true,
                            isOtpVerified: true,
                        }).session(session)))
                        throw new HttpError(409, "Execution cannot safely resume");
                    booking.lifecycleReviewResumeAt = now;
                    booking.set("lifecycleReview", undefined);
                }
                else if (action === "CLOSE_REVIEW") {
                    if (!terminal ||
                        (settlement?.status === "NOT_CREDITED" &&
                            !settlement.settledAt &&
                            (booking.status === "COMPLETED" || booking.execution?.startedAt)) ||
                        prior?.status === "PENDING_FUNDS")
                        throw new HttpError(409, "Settlement or lifecycle is unresolved");
                    booking.set("lifecycleReview", undefined);
                }
                else if (finance) {
                    if (!terminal || !settlement)
                        throw new HttpError(409, "Terminal booking settlement required");
                    const amount = input.amount;
                    if (typeof amount !== "number" ||
                        !Number.isFinite(amount) ||
                        amount < 0 ||
                        !Number.isSafeInteger(Math.round(amount * 100)) ||
                        Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6)
                        throw new HttpError(400, "Invalid amount");
                    const paise = (value) => Math.round(value * 100);
                    const paid = booking.payment.amountPaid;
                    const refunded = booking.payment.refundAmount ?? 0;
                    if (typeof paid !== "number" || !Number.isFinite(paid) || paid <= 0)
                        throw new HttpError(409, "Invalid recorded payment");
                    const max = booking.pricing.coordinatorPayableAmount;
                    const reversed = settlement.reversedAmount ?? 0;
                    if (!Number.isFinite(refunded) ||
                        refunded < 0 ||
                        paise(refunded) > paise(paid) ||
                        !Number.isFinite(settlement.payableAmount) ||
                        settlement.payableAmount < 0 ||
                        !Number.isFinite(reversed) ||
                        reversed < 0 ||
                        paise(reversed) > paise(settlement.payableAmount))
                        throw new HttpError(409, "Settlement or refund balance is invalid");
                    const net = settlement.status === "CREDITED" ? settlement.payableAmount - reversed : 0;
                    if (action === "APPROVE_SETTLEMENT") {
                        if (settlement.status === "CREDITED" &&
                            settlement.payableAmount === 0 &&
                            !settlement.walletTransactionId &&
                            amount === 0) {
                            // Legacy successful zero-value completions had been marked CREDITED.
                            // Repair only the verifiably empty case.
                            settlement.status = "NOT_CREDITED";
                            booking.set("coordinatorSettlement.creditedAt", undefined);
                            booking.set("coordinatorSettlement.settledAt", undefined);
                        }
                        if (settlement.status !== "NOT_CREDITED" ||
                            settlement.settledAt ||
                            !settlement.coordinatorId ||
                            !Number.isFinite(max) ||
                            paise(amount) > paise(max) ||
                            paise(amount + refunded) > paise(paid))
                            throw new HttpError(409, "Invalid or already approved settlement");
                        if (amount > 0 &&
                            !booking.execution?.serviceExecutions?.some((s) => s.status === "COMPLETED"))
                            throw new HttpError(409, "No completed services to settle");
                        if (amount > 0) {
                            const tx = await WalletService.creditCoordinatorEarning({
                                coordinatorId: settlement.coordinatorId,
                                bookingId: booking._id,
                                amount,
                                session,
                            });
                            settlement.walletTransactionId = tx._id;
                            walletTransactionId = tx._id;
                            settlement.status = "CREDITED";
                            settlement.creditedAt = now;
                        }
                        settlement.payableAmount = amount;
                        settlement.settledAt = now;
                    }
                    else if (action === "REVERSE_SETTLEMENT") {
                        if (amount <= 0 ||
                            settlement.status !== "CREDITED" ||
                            !settlement.coordinatorId ||
                            !settlement.walletTransactionId ||
                            paise(amount) > paise(net))
                            throw new HttpError(409, "Invalid reversal amount or settlement");
                        const original = await WalletTransaction.findById(settlement.walletTransactionId).session(session);
                        if (!original ||
                            original.type !== "COORDINATOR_EARNING" ||
                            original.direction !== "CREDIT" ||
                            original.ownerRole !== Role.COORDINATOR ||
                            String(original.ownerId) !== String(settlement.coordinatorId) ||
                            String(original.bookingId) !== bookingId ||
                            !sameAmount(settlement.payableAmount, original.amount))
                            throw new HttpError(409, "Original earning ledger mismatch");
                        const priorReversals = await WalletTransaction.find({
                            bookingId: booking._id,
                            type: "COORDINATOR_EARNING_REVERSAL",
                        })
                            .session(session)
                            .lean();
                        const linked = new Set((settlement.reversalWalletTransactionIds ?? []).map(String));
                        if (priorReversals.length !== linked.size ||
                            priorReversals.some((t) => !linked.has(String(t._id)) ||
                                String(t.ownerId) !== String(settlement.coordinatorId) ||
                                t.ownerRole !== Role.COORDINATOR ||
                                t.direction !== "DEBIT") ||
                            priorReversals.reduce((sum, t) => sum + paise(t.amount), 0) !== paise(reversed))
                            throw new HttpError(409, "Existing reversal ledger mismatch");
                        const tx = await WalletService.reverseCoordinatorEarning({
                            ownerId: settlement.coordinatorId,
                            ownerRole: Role.COORDINATOR,
                            bookingId: booking._id,
                            amount,
                            description: reason,
                            createdBy: actorId,
                            idempotencyKey: "EARNING_REVERSAL:" + id,
                            session,
                        });
                        if (!tx)
                            status = "PENDING_FUNDS";
                        else {
                            settlement.reversedAmount = paise((settlement.reversedAmount ?? 0) + amount) / 100;
                            settlement.reversalWalletTransactionIds ??= [];
                            settlement.reversalWalletTransactionIds.push(tx._id);
                            settlement.reversedAt = now;
                            walletTransactionId = tx._id;
                            if (paise(settlement.reversedAmount) === paise(settlement.payableAmount))
                                settlement.status = "REVERSED";
                        }
                    }
                    else {
                        if (settlement.status === "NOT_CREDITED" &&
                            !settlement.settledAt &&
                            (booking.status === "COMPLETED" || booking.execution?.startedAt))
                            throw new HttpError(409, "Settle completed services first");
                        if (paise(amount) < paise(refunded) || paise(amount + net) > paise(paid))
                            throw new HttpError(409, "Invalid cumulative refund approval");
                        settlement.refundApprovedAmount = amount;
                    }
                }
                else if (action !== "OPEN_DISPUTE")
                    throw new HttpError(400, "Unsupported resolution action");
                // Always write the review document as a transaction fence, including an
                // insufficient-funds decision (which may not otherwise change a booking).
                booking.markModified("lifecycleReview");
                await booking.save({ session });
                const decision = await BookingResolution.findOneAndUpdate({ _id: id }, {
                    $setOnInsert: {
                        bookingId: booking._id,
                        actorId: new Types.ObjectId(actorId),
                        action,
                        reason,
                        fingerprint,
                        createdAt: now,
                        ...(input.amount !== undefined ? { amount: input.amount } : {}),
                        ...(input.scheduledAt ? { scheduledAt: new Date(input.scheduledAt) } : {}),
                    },
                    $set: {
                        status,
                        ...(status === "RESOLVED" ? { resolvedAt: now } : {}),
                        ...(walletTransactionId ? { walletTransactionId } : {}),
                    },
                }, { upsert: true, new: true, session });
                await AuditLogService.record({
                    actorId,
                    actorRole: "ADMIN",
                    action: "booking.review." + action.toLowerCase(),
                    resourceType: "booking_resolution",
                    resourceId: id,
                    outcome: status === "RESOLVED" ? "SUCCESS" : "FAILURE",
                }, session);
                if (booking.userId)
                    released.push(String(booking.userId));
                return decision;
            });
            await this.invalidateBookingCache(bookingId);
            await Promise.allSettled(released.map((id) => RedisCacheService.delete(CacheKeys.chatParticipantIds(id))));
            return result;
        }
        finally {
            await session.endSession();
        }
    }
    static async refundBooking(bookingId, amount, reason, refundedBy, idempotencyKey) {
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error("Refund amount must be greater than zero");
        }
        const normalizedReason = reason?.trim();
        if (!normalizedReason) {
            throw new Error("Refund reason is required");
        }
        if (!/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey ?? ""))
            throw new Error("A valid Idempotency-Key is required");
        if (!Types.ObjectId.isValid(refundedBy))
            throw new Error("Invalid refund administrator");
        const amountPaise = Math.round(amount * 100);
        if (!Number.isSafeInteger(amountPaise) || Math.abs(amount * 100 - amountPaise) > 0.000001)
            throw new Error("Refund amount must have at most two decimal places");
        amount = amountPaise / 100;
        const refundReference = `REF-${crypto.createHash("sha256").update(`${bookingId.toLowerCase()}:${idempotencyKey}`).digest("hex").slice(0, 40).toUpperCase()}`;
        const session = await mongoose.startSession();
        let result;
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking) {
                    throw new Error("Booking not found");
                }
                const paid = booking.payment.amountPaid;
                if (typeof paid !== "number" || !Number.isFinite(paid) || paid <= 0)
                    throw new Error("Recorded paid amount is missing or invalid; review payment before refunding");
                const paidPaise = Math.round(paid * 100);
                const prior = booking.payment.refunds?.find((r) => r.refundId === refundReference);
                if (prior) {
                    if (prior.amount !== amount ||
                        prior.reason !== normalizedReason ||
                        String(prior.refundedBy) !== refundedBy)
                        throw new Error("Refund idempotency conflict");
                    const totalRefunded = booking.payment.refundAmount ?? 0;
                    result = {
                        bookingId: booking._id,
                        bookingReference: booking.bookingReference,
                        paymentStatus: Math.round(totalRefunded * 100) >= paidPaise ? "REFUNDED" : "PARTIAL_REFUND",
                        refundedAmount: prior.amount,
                        totalRefunded,
                        remainingAmount: Math.max(0, paidPaise - Math.round(totalRefunded * 100)) / 100,
                        refundId: refundReference,
                    };
                    return;
                }
                // Only successfully paid bookings can receive a refund.
                if (booking.payment.status !== "PAID" && booking.payment.status !== "PARTIAL_REFUND") {
                    throw new Error("Only paid bookings can be refunded");
                }
                if (!["CANCELLED", "EXPIRED", "COMPLETED"].includes(booking.status))
                    throw new HttpError(409, "Cancel or resolve the booking before refunding");
                const settlement = booking.coordinatorSettlement;
                if (settlement?.status === "NOT_CREDITED" &&
                    !settlement.settledAt &&
                    (booking.status === "COMPLETED" || booking.execution?.startedAt))
                    throw new HttpError(409, "Resolve coordinator settlement before refund");
                if (settlement?.status === "CREDITED" &&
                    (await BookingResolution.exists({
                        bookingId: booking._id,
                        status: "PENDING_FUNDS",
                    }).session(session)))
                    throw new HttpError(409, "Pending coordinator reversal must be resolved before refund");
                const netEarning = settlement?.status === "CREDITED"
                    ? settlement.payableAmount - (settlement.reversedAmount ?? 0)
                    : 0;
                if (settlement && ["CREDITED", "REVERSED"].includes(settlement.status)) {
                    if (!settlement.walletTransactionId ||
                        !settlement.coordinatorId ||
                        !Number.isFinite(netEarning) ||
                        netEarning < 0)
                        throw new HttpError(409, "Invalid settlement ledger reference");
                    const earning = await WalletTransaction.findById(settlement.walletTransactionId).session(session);
                    if (!earning ||
                        earning.type !== "COORDINATOR_EARNING" ||
                        earning.direction !== "CREDIT" ||
                        earning.ownerRole !== Role.COORDINATOR ||
                        String(earning.ownerId) !== String(settlement.coordinatorId) ||
                        String(earning.bookingId) !== String(booking._id) ||
                        !sameAmount(settlement.payableAmount, earning.amount))
                        throw new HttpError(409, "Earning ledger mismatch");
                    const reversals = await WalletTransaction.find({
                        bookingId: booking._id,
                        type: "COORDINATOR_EARNING_REVERSAL",
                    })
                        .session(session)
                        .lean();
                    const linked = new Set((settlement.reversalWalletTransactionIds ?? []).map(String));
                    if (reversals.length !== linked.size ||
                        reversals.some((t) => !linked.has(String(t._id)) ||
                            String(t.ownerId) !== String(settlement.coordinatorId) ||
                            t.ownerRole !== Role.COORDINATOR ||
                            t.direction !== "DEBIT") ||
                        reversals.reduce((sum, t) => sum + Math.round(t.amount * 100), 0) !==
                            Math.round((settlement.reversedAmount ?? 0) * 100) ||
                        (settlement.status === "REVERSED" &&
                            !sameAmount(settlement.payableAmount, settlement.reversedAmount ?? 0)))
                        throw new HttpError(409, "Reversal ledger mismatch");
                }
                if (netEarning > 0 &&
                    Math.round(((booking.payment.refundAmount ?? 0) + amount) * 100) >
                        Math.round((settlement.refundApprovedAmount ?? 0) * 100))
                    throw new HttpError(409, "Finance refund approval required");
                if (Math.round((netEarning + (booking.payment.refundAmount ?? 0) + amount) * 100) > paidPaise)
                    throw new HttpError(409, "Refund plus net settlement exceeds paid amount");
                // Refund always goes to the booking purchaser / payer.
                if (!booking.userId) {
                    throw new Error("Booking user not found");
                }
                const alreadyRefunded = booking.payment.refundAmount ?? 0;
                const refundedPaise = Math.round(alreadyRefunded * 100);
                if (!Number.isSafeInteger(paidPaise) ||
                    !Number.isSafeInteger(refundedPaise) ||
                    refundedPaise < 0 ||
                    refundedPaise > paidPaise)
                    throw new Error("Invalid recorded refund balance");
                const remainingRefundableAmount = (paidPaise - refundedPaise) / 100;
                if (amount > remainingRefundableAmount) {
                    throw new Error(`Maximum refundable amount is ₹${remainingRefundableAmount}`);
                }
                // Optional admin/user reference. Because exactOptionalPropertyTypes is enabled, don't pass undefined.
                const createdBy = refundedBy && Types.ObjectId.isValid(refundedBy)
                    ? new Types.ObjectId(refundedBy)
                    : undefined;
                // Credit refund directly to the USER wallet. WalletService handles: - wallet balance - wallet transaction - idempotency - wallet outbox event using the SAME Mongo session.
                const walletTransaction = await WalletService.creditBookingRefund({
                    userId: booking.userId,
                    bookingId: booking._id,
                    refundId: refundReference,
                    amount,
                    reason: normalizedReason,
                    ...(createdBy ? { createdBy } : {}),
                    session,
                });
                const now = new Date();
                const finalTotalRefunded = (refundedPaise + amountPaise) / 100;
                booking.payment.refundAmount = finalTotalRefunded;
                booking.payment.refundedAt = now;
                booking.payment.refunds ??= [];
                booking.payment.refunds.push({
                    refundId: refundReference,
                    amount,
                    reason: normalizedReason,
                    destination: "WALLET",
                    walletTransactionId: walletTransaction._id,
                    refundedAt: now,
                    ...(createdBy ? { refundedBy: createdBy } : {}),
                });
                const finalPaymentStatus = refundedPaise + amountPaise >= paidPaise ? "REFUNDED" : "PARTIAL_REFUND";
                booking.payment.status = finalPaymentStatus;
                if (booking.cancellation) {
                    booking.cancellation.refundAmount = finalTotalRefunded;
                    booking.cancellation.refundPercentage =
                        Math.round((finalTotalRefunded / paid) * 10000) / 100;
                }
                await booking.save({ session });
                // Refund is already completed once the wallet credit succeeds. There is no PENDING gateway refund state anymore.
                await OutboxService.createEvent({
                    eventId: `PAYMENT.REFUNDED:${booking._id.toString()}:${refundReference}`,
                    eventType: DOMAIN_EVENTS.PAYMENT_REFUNDED,
                    aggregateType: "BOOKING",
                    aggregateId: booking._id.toString(),
                    payload: {
                        bookingId: booking._id.toString(),
                        bookingReference: booking.bookingReference,
                        userId: booking.userId.toString(),
                        refundId: refundReference,
                        refundedAmount: amount,
                        totalRefunded: finalTotalRefunded,
                        remainingAmount: (paidPaise - refundedPaise - amountPaise) / 100,
                        paymentStatus: finalPaymentStatus,
                        refundDestination: "WALLET",
                        reason: normalizedReason,
                    },
                    session,
                });
                result = {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    paymentStatus: finalPaymentStatus,
                    refundedAmount: amount,
                    totalRefunded: finalTotalRefunded,
                    remainingAmount: (paidPaise - refundedPaise - amountPaise) / 100,
                    refundId: refundReference,
                };
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        return result;
    }
    // Close an unpaid order only when provider verification proves it is closed,
    // or a local checkout never reserved an external order. The order ID guard
    // prevents a stale reconciliation result from closing a newer checkout.
    static async closeUnpaidBooking(bookingId, orderId) {
        const session = await mongoose.startSession();
        let expired = false, released = false;
        try {
            await session.withTransaction(async () => {
                expired = false;
                released = false;
                const booking = await Booking.findOne({
                    _id: bookingId,
                    isDeleted: false,
                    status: { $in: ["PENDING_PAYMENT", "EXPIRED", "CANCELLED"] },
                    "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
                    "payment.reconciliationState": { $nin: ["CLOSED", "REVIEW_REQUIRED"] },
                    ...(orderId
                        ? { "payment.providerOrderId": orderId }
                        : {
                            $or: [
                                { "payment.providerOrderId": { $exists: false } },
                                { "payment.providerOrderId": null },
                                { "payment.providerOrderId": "" },
                            ],
                        }),
                }).session(session);
                if (!booking || (booking.payment.amountPaid ?? 0) > 0)
                    return;
                if (!orderId &&
                    booking.status === "PENDING_PAYMENT" &&
                    (!booking.paymentExpiresAt || booking.paymentExpiresAt > new Date()))
                    return;
                const now = new Date();
                expired = booking.status === "PENDING_PAYMENT";
                const eventSuffix = orderId ??
                    `LOCAL-${booking.paymentExpiresAt?.getTime() ?? booking.updatedAt?.getTime() ?? 0}`;
                if (expired)
                    booking.status = "EXPIRED";
                booking.payment.status = "FAILED";
                booking.payment.failureReason = expired ? "Payment window expired" : "Payment order closed";
                booking.payment.reconciliationState = "CLOSED";
                booking.payment.reconciliationCheckedAt = now;
                booking.set("payment.nextReconciliationAt", undefined);
                booking.set("paymentExpiresAt", undefined);
                await booking.save({ session });
                const updated = await Cart.updateOne({ _id: booking.cartId, activeBookingId: booking._id, status: "CHECKOUT_PENDING" }, {
                    $set: { status: "ACTIVE" },
                    $unset: {
                        activeBookingId: 1,
                        checkoutExpiresAt: 1,
                        checkedOutAt: 1,
                        convertedToBookingAt: 1,
                        checkoutRecoveryNextAt: 1,
                    },
                }, { session });
                released = updated.modifiedCount > 0;
                if (expired && booking.userId) {
                    await OutboxService.createEvent({
                        eventId: `PAYMENT.FAILED:${booking._id}:EXPIRED:${eventSuffix}`,
                        eventType: DOMAIN_EVENTS.PAYMENT_FAILED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: booking.userId.toString(),
                            reason: "Payment window expired",
                        },
                        session,
                    });
                }
            });
        }
        finally {
            await session.endSession();
        }
        if (expired || released)
            await this.invalidateBookingCache(bookingId);
        return { expired, released };
    }
    static async reconcileBookingPayment(bookingId) {
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking ||
            !["PENDING_PAYMENT", "EXPIRED", "CANCELLED"].includes(booking.status) ||
            !isUnpaid(booking.payment.status) ||
            (booking.payment.amountPaid ?? 0) > 0 ||
            ["CLOSED", "REVIEW_REQUIRED"].includes(booking.payment.reconciliationState ?? ""))
            return { outcome: "SKIPPED", expired: false, released: false };
        const now = new Date();
        const orderId = booking.payment.providerOrderId;
        const due = booking.status !== "PENDING_PAYMENT" ||
            !!(booking.paymentExpiresAt && booking.paymentExpiresAt <= now);
        const defer = async (delay) => Booking.updateOne({
            _id: booking._id,
            status: booking.status,
            "payment.providerOrderId": orderId ?? "",
            "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
            "payment.reconciliationState": { $nin: ["CLOSED", "REVIEW_REQUIRED"] },
        }, {
            $set: {
                "payment.reconciliationState": "WAITING",
                "payment.reconciliationCheckedAt": now,
                "payment.nextReconciliationAt": new Date(!due && booking.paymentExpiresAt
                    ? Math.min(+now + delay, +booking.paymentExpiresAt)
                    : +now + delay),
            },
        });
        const close = async () => ({
            outcome: "CLOSED",
            ...(await this.closeUnpaidBooking(bookingId, orderId)),
        });
        if (!orderId) {
            // A reserved ID is persisted before createOrder, so no ID means no
            // external order in the new workflow. Legacy ambiguous checkouts are
            // covered by the rollout review in the deployment guide.
            return due ? close() : { outcome: "WAITING", expired: false, released: false };
        }
        try {
            let order;
            try {
                order = await CashfreeService.getOrder(orderId);
            }
            catch (error) {
                // A reservation without a provider session can exist if createOrder
                // never succeeded. Leave a grace window for in-flight/ambiguous creates.
                const pastGrace = due &&
                    !!booking.paymentExpiresAt &&
                    +now >= +booking.paymentExpiresAt + ORDER_CREATION_GRACE_MS;
                if (error.statusCode === 404 &&
                    !booking.payment.paymentSessionId &&
                    pastGrace) {
                    return await close();
                }
                throw error;
            }
            if (!order || order.order_id !== orderId || typeof order.order_status !== "string")
                throw new Error("Invalid Cashfree order response");
            const status = order.order_status.toUpperCase();
            // Only an authoritative successful transaction can confirm payment.
            const attempts = await CashfreeService.listOrderPayments(orderId);
            for (const attempt of attempts)
                captureId(orderId, attempt);
            const captured = attempts.filter((attempt) => attempt.payment_status === "SUCCESS" && attempt.is_captured !== false);
            if (captured.length > 1) {
                const session = await mongoose.startSession();
                try {
                    await session.withTransaction(async () => {
                        const active = await Booking.findById(booking._id).session(session);
                        if (!active)
                            throw new Error("Booking no longer exists");
                        for (const payment of captured) {
                            if (active.payment.providerPaymentId === String(payment.cf_payment_id))
                                continue;
                            await this.recordPaymentIncident({
                                bookingId: booking._id,
                                orderId,
                                paymentId: String(payment.cf_payment_id),
                                amount: Number(payment.payment_amount),
                                ...(payment.payment_currency ? { currency: payment.payment_currency } : {}),
                                reason: active.payment.providerOrderId !== orderId
                                    ? "SUPERSEDED_ORDER"
                                    : isUnpaid(active.payment.status)
                                        ? "CART_STATE_CONFLICT"
                                        : "DUPLICATE_CAPTURE",
                                session,
                            });
                        }
                    });
                }
                finally {
                    await session.endSession();
                }
                return { outcome: "REVIEW_OR_ALREADY_PROCESSED", expired: false, released: false };
            }
            const successful = captured[0];
            if (successful) {
                if (!successful.cf_payment_id || (successful.order_id && successful.order_id !== orderId))
                    throw new Error("Invalid Cashfree payment response");
                const rawTime = successful.payment_completion_time ?? successful.payment_time;
                const paidAt = rawTime && !Number.isNaN(+new Date(rawTime)) ? new Date(rawTime) : now;
                const confirmed = await this.confirmSuccessfulPayment({
                    bookingId,
                    orderId,
                    providerPaymentId: String(successful.cf_payment_id),
                    amountPaid: Number(successful.payment_amount),
                    paidAt,
                    ...(successful.payment_group ? { paymentMethod: successful.payment_group } : {}),
                    ...(successful.payment_currency ? { currency: successful.payment_currency } : {}),
                });
                return {
                    outcome: confirmed ? "CONFIRMED" : "REVIEW_OR_ALREADY_PROCESSED",
                    expired: false,
                    released: false,
                };
            }
            // An uncaptured SUCCESS is ambiguous, even if order is terminal.
            if (terminalWithoutCapture(status, attempts))
                return await close();
            await defer(due ? PAYMENT_RECHECK_MS : PAYMENT_RECONCILIATION_MS);
            return {
                outcome: "WAITING",
                providerStatus: status,
                expired: false,
                released: false,
            };
        }
        catch {
            // A gateway or DB error is NOT proof of nonpayment. Keep cart locked.
            await defer(PAYMENT_RECHECK_MS);
            console.error("[PAYMENT RECONCILIATION] Verification failed for booking", bookingId);
            return { outcome: "ERROR", expired: false, released: false };
        }
    }
    static async processPaymentRecoveryBatch(expiryOnly) {
        const now = new Date();
        const dueFilter = {
            $or: [
                { "payment.nextReconciliationAt": { $lte: now } },
                { "payment.nextReconciliationAt": { $exists: false } },
                { "payment.nextReconciliationAt": null },
            ],
        };
        const bookings = await Booking.find({
            isDeleted: false,
            "payment.status": { $in: ["PENDING", "PROCESSING", "FAILED"] },
            "payment.reconciliationState": { $nin: ["CLOSED", "REVIEW_REQUIRED"] },
            $and: [
                dueFilter,
                expiryOnly
                    ? { status: "PENDING_PAYMENT", paymentExpiresAt: { $lte: now } }
                    : {
                        $or: [
                            {
                                status: "PENDING_PAYMENT",
                                "payment.providerOrderId": { $type: "string", $ne: "" },
                            },
                            { status: { $in: ["EXPIRED", "CANCELLED"] } },
                        ],
                    },
            ],
        })
            .sort({ "payment.nextReconciliationAt": 1, _id: 1 })
            .limit(12)
            .select("_id")
            .lean();
        const result = {
            processed: 0,
            expiredBookings: 0,
            releasedCarts: 0,
            confirmed: 0,
            deferred: 0,
            reviewOrAlreadyProcessed: 0,
            failed: 0,
        };
        // Bound I/O and avoid starving other jobs; each booking's mutation is
        // transactional and conditioned on the current provider order ID.
        for (let i = 0; i < bookings.length; i += 3) {
            await Promise.all(bookings.slice(i, i + 3).map(async (booking) => {
                try {
                    const outcome = await this.reconcileBookingPayment(booking._id.toString());
                    result.processed++;
                    if (outcome.expired)
                        result.expiredBookings++;
                    if (outcome.released)
                        result.releasedCarts++;
                    if (outcome.outcome === "CONFIRMED")
                        result.confirmed++;
                    if (outcome.outcome === "WAITING")
                        result.deferred++;
                    if (outcome.outcome === "REVIEW_OR_ALREADY_PROCESSED")
                        result.reviewOrAlreadyProcessed++;
                    if (outcome.outcome === "ERROR")
                        result.failed++;
                }
                catch {
                    result.failed++;
                    console.error("[PAYMENT RECONCILIATION] Booking processing failed", booking._id.toString());
                }
            }));
        }
        return result;
    }
    static async expirePendingPayments() {
        return this.processPaymentRecoveryBatch(true);
    }
    static async reconcilePendingPayments() {
        return this.processPaymentRecoveryBatch(false);
    }
    static async cancelBooking(bookingId, userId, role, reason) {
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        const isOwner = booking.userId?.toString() === userId;
        const isAssignedCoordinator = booking.assignment?.assignedCoordinatorId?.toString() === userId;
        if (role === Role.USER) {
            if (!isOwner) {
                throw new Error("You are not authorized to cancel this booking");
            }
        }
        else if (role === Role.COORDINATOR) {
            if (!isAssignedCoordinator) {
                throw new Error("You are not authorized to cancel this booking");
            }
        }
        else if (role === Role.ADMIN) {
            // No ownership/assignment restriction.
        }
        else {
            throw new Error("You are not authorized to cancel this booking");
        }
        const result = await this.updateBookingStatus(bookingId, "CANCELLED", userId, role, reason);
        if (isUnpaid(result.paymentStatus)) {
            // Cashfree ACTIVE or unreachable remains locked, and the recovery cron retries.
            try {
                await this.reconcileBookingPayment(bookingId);
            }
            catch {
                /* persisted retry remains due */
            }
        }
        return result;
    }
    static async getMyBookingById(bookingId, userId, role) {
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const bookingObjectId = new Types.ObjectId(bookingId);
        const userObjectId = new Types.ObjectId(userId);
        // Build access condition according to authenticated role.
        const query = { _id: bookingObjectId, isDeleted: false };
        // USER can view: 1. Their own booking 2. Booking where they are beneficiary
        if (role === Role.USER) {
            query.$or = [{ userId: userObjectId }, { beneficiaryUserId: userObjectId }];
        }
        // COORDINATOR can view: 1. Booking currently assigned to them 2. Booking where they currently have    a pending assignment request
        else if (role === Role.COORDINATOR) {
            query.$or = [
                { "assignment.assignedCoordinatorId": userObjectId },
                {
                    status: { $in: ["ASSIGNMENT_PENDING", "ASSIGNED"] },
                    "payment.status": "PAID",
                    $expr: {
                        $anyElementTrue: [
                            {
                                $map: {
                                    input: { $ifNull: ["$assignment.requests", []] },
                                    as: "r",
                                    in: {
                                        $and: [
                                            { $eq: ["$$r.coordinatorId", userObjectId] },
                                            { $eq: ["$$r.status", "PENDING"] },
                                            {
                                                $eq: [
                                                    { $ifNull: ["$$r.assignmentRound", 1] },
                                                    { $ifNull: ["$assignment.currentRound", 1] },
                                                ],
                                            },
                                            { $gt: ["$$r.responseDeadlineAt", new Date()] },
                                        ],
                                    },
                                },
                            },
                        ],
                    },
                },
            ];
        }
        else {
            throw new Error("You are not authorized to view this booking");
        }
        const booking = await Booking.findOne(query)
            .populate({
            path: "assignment.assignedCoordinatorId",
            select: {
                fullName: 1,
                profileImage: 1,
                gender: 1,
                caste: 1,
                gotra: 1,
                userReference: 1,
                "coordinatorProfile.averageRating": 1,
                "coordinatorProfile.totalRatings": 1,
                "coordinatorProfile.totalCompletedBookings": 1,
                "coordinatorProfile.availabilityStatus": 1,
            },
        })
            .populate({
            path: "assignment.requests.coordinatorId",
            select: {
                fullName: 1,
                profileImage: 1,
                gender: 1,
                caste: 1,
                gotra: 1,
                userReference: 1,
                "coordinatorProfile.averageRating": 1,
                "coordinatorProfile.totalRatings": 1,
                "coordinatorProfile.totalCompletedBookings": 1,
                "coordinatorProfile.availabilityStatus": 1,
            },
        })
            .lean();
        if (!booking) {
            throw new Error("Booking not found");
        }
        // Current assigned coordinator.
        const assignedCoordinator = booking.assignment?.assignedCoordinatorId;
        const coordinator = assignedCoordinator && typeof assignedCoordinator === "object"
            ? {
                coordinatorId: assignedCoordinator._id,
                fullName: assignedCoordinator.fullName,
                profileImage: assignedCoordinator.profileImage,
                gender: assignedCoordinator.gender,
                userReference: assignedCoordinator.userReference,
                caste: assignedCoordinator.caste,
                gotra: assignedCoordinator.gotra,
                rating: {
                    averageRating: assignedCoordinator.coordinatorProfile?.averageRating ?? 0,
                    totalRatings: assignedCoordinator.coordinatorProfile?.totalRatings ?? 0,
                },
                experience: {
                    totalCompletedBookings: assignedCoordinator.coordinatorProfile?.totalCompletedBookings ?? 0,
                },
                availabilityStatus: assignedCoordinator.coordinatorProfile?.availabilityStatus,
            }
            : null;
        // USER: Can see all assignment requests. COORDINATOR: Can only see their own request. This prevents coordinator A from seeing coordinator B/C details.
        const assignmentRequests = booking.assignment?.requests ?? [];
        const visibleRequests = role === Role.COORDINATOR
            ? assignmentRequests.filter((request) => {
                const populatedCoordinator = request.coordinatorId;
                const requestCoordinatorId = populatedCoordinator && typeof populatedCoordinator === "object"
                    ? populatedCoordinator._id?.toString()
                    : populatedCoordinator?.toString();
                return requestCoordinatorId === userId;
            })
            : assignmentRequests;
        // Format visible coordinator requests.
        const coordinatorRequests = visibleRequests.map((request) => {
            const requestedCoordinator = request.coordinatorId;
            return {
                requestId: request._id,
                status: request.status,
                assignmentType: request.assignmentType,
                requestedAt: request.requestedAt,
                responseDeadlineAt: request.responseDeadlineAt,
                respondedAt: request.respondedAt,
                rejectionReason: request.rejectionReason,
                coordinator: requestedCoordinator && typeof requestedCoordinator === "object"
                    ? {
                        coordinatorId: requestedCoordinator._id,
                        fullName: requestedCoordinator.fullName,
                        profileImage: requestedCoordinator.profileImage,
                        gender: requestedCoordinator.gender,
                        userReference: requestedCoordinator.userReference,
                        caste: requestedCoordinator.caste,
                        gotra: requestedCoordinator.gotra,
                        rating: {
                            averageRating: requestedCoordinator.coordinatorProfile?.averageRating ?? 0,
                            totalRatings: requestedCoordinator.coordinatorProfile?.totalRatings ?? 0,
                        },
                        experience: {
                            totalCompletedBookings: requestedCoordinator.coordinatorProfile?.totalCompletedBookings ?? 0,
                        },
                        availabilityStatus: requestedCoordinator.coordinatorProfile?.availabilityStatus,
                    }
                    : null,
            };
        });
        const customerPricing = this.buildCustomerPricing(booking.pricing);
        // USER only sees customer facing pricing. COORDINATOR additionally sees their potential/final payable amount.
        const pricing = role === Role.COORDINATOR
            ? { ...customerPricing, coordinatorPayableAmount: booking.pricing.coordinatorPayableAmount }
            : customerPricing;
        const safeEntries = this.sanitizeBookingEntriesForNonAdmin(booking.entries ?? []);
        const assignment = booking.assignment;
        // Coordinator settlement should only be visible to the FINAL assigned coordinator
        const isCurrentAssignedCoordinator = role === Role.COORDINATOR && assignedCoordinator?._id?.toString() === userId;
        const coordinatorSettlement = isCurrentAssignedCoordinator && booking.coordinatorSettlement
            ? {
                status: booking.coordinatorSettlement.status,
                payableAmount: booking.coordinatorSettlement.payableAmount,
                creditedAt: booking.coordinatorSettlement.creditedAt,
                reversedAmount: booking.coordinatorSettlement.reversedAmount,
                reversedAt: booking.coordinatorSettlement.reversedAt,
            }
            : undefined;
        return {
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            status: booking.status,
            bookedBy: booking.bookedBy,
            bookingFor: booking.bookingFor,
            customerDetails: booking.customerDetails,
            pricing,
            payment: {
                status: booking.payment.status,
                method: booking.payment.paymentMethod,
                gateway: booking.payment.gateway,
                amountPaid: booking.payment.amountPaid,
                currency: booking.payment.currency,
                paidAt: booking.payment.paidAt,
                // I would NOT expose provider IDs here unless your frontend specifically requires them.
            },
            entries: safeEntries,
            tierSnapshot: booking.tierSnapshot,
            locationSnapshot: booking.locationSnapshot,
            scheduledAt: booking.scheduledAt,
            completedAt: booking.completedAt,
            notes: booking.notes ?? null,
            assignment: assignment
                ? {
                    ...assignment,
                    assignedCoordinatorId: assignedCoordinator?._id ?? assignedCoordinator ?? null,
                    requests: coordinatorRequests,
                }
                : null,
            coordinator,
            ...(coordinatorSettlement ? { coordinatorSettlement } : {}),
            cancellation: booking.cancellation,
            execution: booking.execution,
            createdAt: booking.createdAt,
            updatedAt: booking.updatedAt,
        };
    }
    static async getMyBookings(params) {
        return this.findBookings({
            accessibleByUserId: params.userId,
            ...(params.searchTerm && {
                searchTerm: params.searchTerm,
            }),
            ...(params.status && {
                status: params.status,
            }),
            ...(params.page && {
                page: params.page,
            }),
            ...(params.limit && {
                limit: params.limit,
            }),
            ...(params.sortBy && {
                sortBy: params.sortBy,
            }),
            ...(params.sortOrder && {
                sortOrder: params.sortOrder,
            }),
            includeCoordinatorProfile: true,
        });
    }
    static async getBookingCategory(status) {
        switch (status) {
            case "PENDING_PAYMENT":
                return "PAYMENT_PENDING";
            case "EXPIRED":
                return "EXPIRED";
            case "IN_PROGRESS":
                return "ONGOING";
            case "COMPLETED":
                return "COMPLETED";
            case "CANCELLED":
                return "CANCELLED";
            default:
                return "UPCOMING";
        }
    }
    static async getAvailableCoordinators(bookingId, userId, options = {}) {
        // 1. FETCH + VALIDATE BOOKING
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.payment.status !== "PAID") {
            throw new Error("Payment must be completed before selecting a coordinator");
        }
        if (!["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"].includes(booking.status)) {
            throw new Error("Coordinator selection is not available for this booking");
        }
        const isOwner = booking.userId?.toString() === userId;
        const assignment = booking.assignment;
        const activeReassignment = assignment?.reassignment;
        const currentRound = assignment?.currentRound ?? 1;
        // Active manual-selection phase of AUTO reassignment. requestReassignment() always creates USER/COORDINATOR reassignment with mode AUTO. The currently assigned coordinator stays assigned until one replacement coordinator accepts.
        const isActiveReassignment = booking.status === "ASSIGNED" &&
            assignment?.status === "ACCEPTED" &&
            !!assignment.assignedCoordinatorId &&
            !!activeReassignment &&
            activeReassignment.mode === "AUTO" &&
            activeReassignment.assignmentRound === currentRound &&
            (activeReassignment.requestedByRole === "USER" ||
                activeReassignment.requestedByRole === "COORDINATOR") &&
            (activeReassignment.status === "PENDING_REPLACEMENT" ||
                activeReassignment.status === "REPLACEMENT_REQUESTED");
        // Coordinator access is allowed only to the coordinator who actually initiated this active reassignment. Also make sure that coordinator is still the currently assigned coordinator. requestReassignment() guarantees this when the reassignment is created.
        const isRequestingCoordinator = isActiveReassignment &&
            activeReassignment.requestedByRole === "COORDINATOR" &&
            activeReassignment.requestedBy.toString() === userId &&
            assignment.assignedCoordinatorId?.toString() === userId;
        // Booking owner may use: - initial coordinator selection - reschedule selection - USER reassignment selection Assigned coordinator may use: - only the reassignment they initiated.
        if (!isOwner && !isRequestingCoordinator) {
            throw new Error("You are not authorized to view available coordinators for this booking");
        }
        // Never mix rescheduling and reassignment.
        if (isActiveReassignment && options.scheduledAt) {
            throw new Error("Booking cannot be rescheduled while reassignment is in progress");
        }
        // ASSIGNED booking normally cannot expose coordinator selection. Exceptions: 1. User is checking coordinators for a new reschedule date. 2. Active USER/COORDINATOR reassignment is in progress.
        if (booking.status === "ASSIGNED" && !options.scheduledAt && !isActiveReassignment) {
            throw new Error("Coordinator cannot be changed directly for an assigned booking");
        }
        // 2. LOAD ADMIN CONFIGURATION Coordinator matching/ranking rules are controlled by admin configuration. The user cannot override these values through query params.
        const coordinatorConfig = await CoordinatorSelectionConfigService.getEffectiveConfig();
        // 3. RESOLVE BOOKING SERVICE LOCATIONS
        const locationIds = this.getBookingLocationIds(booking);
        if (locationIds.length === 0) {
            throw new Error("No service location found in booking");
        }
        // 4. DETERMINE TARGET SCHEDULE DATE During normal coordinator selection:     booking.scheduledAt During reschedule coordinator selection:     options.scheduledAt
        let targetScheduledAt = booking.scheduledAt;
        if (options.scheduledAt) {
            const requestedDate = new Date(options.scheduledAt);
            if (Number.isNaN(requestedDate.getTime())) {
                throw new Error("Invalid scheduled date");
            }
            if (requestedDate <= new Date()) {
                throw new Error("Scheduled date must be in the future");
            }
            targetScheduledAt = requestedDate;
        }
        // 5. FIND COORDINATORS ALREADY REQUESTED This is date-aware. Coordinators already requested for this same target date should not appear again. A coordinator rejected/expired for another scheduled date can become eligible again after rescheduling.
        const requestedCoordinatorIds = this.getRequestedCoordinatorIds(booking, targetScheduledAt);
        const currentRoundRequests = (booking.assignment?.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === currentRound);
        const manualRequestCount = currentRoundRequests.filter((request) => request.assignmentType === "MANUAL").length;
        const automaticFallbackStarted = currentRoundRequests.some((request) => request.assignmentType === "AUTO");
        const maxManualRequests = isActiveReassignment
            ? this.getReassignmentManualRequestLimit(activeReassignment.requestedByRole)
            : options.scheduledAt
                ? MAX_RESCHEDULE_USER_REQUESTS
                : null;
        const manualLimitReached = maxManualRequests !== null && manualRequestCount >= maxManualRequests;
        const excludedCoordinatorIds = new Map();
        for (const id of requestedCoordinatorIds) {
            excludedCoordinatorIds.set(id.toString(), id);
        }
        // During USER reassignment, the currently assigned coordinator is the fallback owner and must not be offered as replacement.
        if (isActiveReassignment && booking.assignment?.assignedCoordinatorId) {
            const assignedId = new Types.ObjectId(booking.assignment.assignedCoordinatorId.toString());
            excludedCoordinatorIds.set(assignedId.toString(), assignedId);
        }
        // 6. BUILD BASE COORDINATOR QUERY
        const query = {
            role: Role.COORDINATOR,
            isActive: true,
            isDocumentVerified: true,
            "coordinatorProfile.approvalStatus": "APPROVED",
            "coordinatorProfile.availabilityStatus": "AVAILABLE",
        };
        // Never return a date-unfiltered selection list.
        if (!targetScheduledAt)
            throw new Error("Booking schedule is required");
        query["coordinatorProfile.unavailableDates"] =
            this.buildCoordinatorUnavailableDateFilter(targetScheduledAt);
        const normalizedSearchTerm = options.searchTerm?.trim();
        if (normalizedSearchTerm) {
            const escapedSearchTerm = normalizedSearchTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const searchRegex = new RegExp(escapedSearchTerm, "i");
            query.$or = [{ fullName: searchRegex }];
        }
        // 7. BUILD SERVICEABLE LOCATION MATCH
        const serviceableLocationMatch = { locationId: { $in: locationIds } };
        // 8. APPLY ADMIN CASTE MATCHING RULE
        if (coordinatorConfig.matchCaste) {
            const bookingCaste = booking.customerDetails?.caste?.trim();
            if (!bookingCaste) {
                throw new Error("Caste matching is enabled, but booking caste is missing");
            }
            serviceableLocationMatch.caste = bookingCaste;
        }
        // 9. APPLY ADMIN GOTRA MATCHING RULE
        if (coordinatorConfig.matchGotra) {
            const bookingGotra = booking.customerDetails?.gotra?.trim();
            if (!bookingGotra) {
                throw new Error("Gotra matching is enabled, but booking gotra is missing");
            }
            serviceableLocationMatch.gotra = bookingGotra;
        }
        // Caste/gotra must belong to the SAME serviceable location entry as the matching booking location. $elemMatch is therefore important here.
        query["coordinatorProfile.serviceableLocations"] = { $elemMatch: serviceableLocationMatch };
        query["coordinatorProfile.serviceableLocations.locationId"] = { $all: locationIds };
        // 10. EXCLUDE ALREADY REQUESTED COORDINATORS
        if (manualLimitReached || (isActiveReassignment && automaticFallbackStarted)) {
            // No more manual coordinator selections should be offered.
            query._id = { $in: [] };
        }
        else if (excludedCoordinatorIds.size > 0) {
            query._id = { $nin: Array.from(excludedCoordinatorIds.values()) };
        }
        // 11. APPLY ADMIN MINIMUM RATING
        if (coordinatorConfig.minRating > 0) {
            query["coordinatorProfile.averageRating"] = { $gte: coordinatorConfig.minRating };
        }
        // 12. APPLY ADMIN MINIMUM COMPLETED BOOKINGS
        if (coordinatorConfig.minCompletedBookings > 0) {
            query["coordinatorProfile.totalCompletedBookings"] = {
                $gte: coordinatorConfig.minCompletedBookings,
            };
        }
        // 13. APPLY AUTO ASSIGNMENT CONFIGURATION true   -> only coordinators with auto assignment enabled false   -> only coordinators with auto assignment disabled null   -> don't filter by auto assignment preference
        if (coordinatorConfig.autoAssignmentEnabled !== null) {
            query["coordinatorProfile.autoAssignmentEnabled"] = coordinatorConfig.autoAssignmentEnabled;
        }
        // 14. BUILD ADMIN-CONTROLLED SORT
        const sortDirection = coordinatorConfig.sortOrder === "asc" ? 1 : -1;
        const sort = {};
        switch (coordinatorConfig.sortBy) {
            case "completedBookings":
                sort["coordinatorProfile.totalCompletedBookings"] = sortDirection;
                // Stable secondary sorting.
                sort["coordinatorProfile.averageRating"] = -1;
                break;
            case "acceptanceRate":
                sort["coordinatorProfile.acceptanceRate"] = sortDirection;
                sort["coordinatorProfile.averageRating"] = -1;
                break;
            case "rating":
            default:
                sort["coordinatorProfile.averageRating"] = sortDirection;
                sort["coordinatorProfile.totalCompletedBookings"] = -1;
                break;
        }
        // 15. FETCH POSSIBLE COORDINATORS maxDailyBookings is selected because it is needed internally for the daily capacity check below.
        const coordinators = await User.find(query)
            .select({
            fullName: 1,
            profileImage: 1,
            gender: 1,
            caste: 1,
            gotra: 1,
            userReference: 1,
            "coordinatorProfile.averageRating": 1,
            "coordinatorProfile.totalRatings": 1,
            "coordinatorProfile.totalCompletedBookings": 1,
            "coordinatorProfile.acceptanceRate": 1,
            "coordinatorProfile.availabilityStatus": 1,
            "coordinatorProfile.maxDailyBookings": 1,
        })
            .sort(sort)
            .lean();
        // 16. CHECK DAILY BOOKING CAPACITY
        let availableCoordinators = coordinators;
        if (targetScheduledAt && coordinators.length > 0) {
            const { startOfDay, endOfDay } = indianBookingDayRange(targetScheduledAt);
            // Fetch all assigned/in-progress bookings for these coordinators in one aggregation instead of performing one countDocuments() query per coordinator. This avoids the N+1 query problem.
            const coordinatorIds = coordinators.map((coordinator) => coordinator._id);
            const bookingCounts = await Booking.aggregate([
                {
                    $match: {
                        _id: { $ne: booking._id },
                        isDeleted: false,
                        "assignment.assignedCoordinatorId": { $in: coordinatorIds },
                        scheduledAt: { $gte: startOfDay, $lte: endOfDay },
                        status: { $in: ["ASSIGNED", "IN_PROGRESS"] },
                    },
                },
                {
                    $group: { _id: "$assignment.assignedCoordinatorId", count: { $sum: 1 } },
                },
            ]);
            // Convert aggregation result into: coordinatorId -> assigned booking count
            const bookingCountMap = new Map();
            for (const item of bookingCounts) {
                bookingCountMap.set(item._id.toString(), item.count);
            }
            const conflicting = await Booking.distinct("assignment.assignedCoordinatorId", {
                _id: { $ne: booking._id },
                isDeleted: false,
                "assignment.assignedCoordinatorId": { $in: coordinatorIds },
                status: { $in: ["ASSIGNED", "IN_PROGRESS"] },
                scheduledAt: overlapRange(targetScheduledAt),
            });
            const conflictSet = new Set(conflicting.map(String));
            // Remove coordinators who have reached their maximum daily booking capacity.
            availableCoordinators = coordinators.filter((coordinator) => {
                const coordinatorId = coordinator._id.toString();
                const assignedBookings = bookingCountMap.get(coordinatorId) ?? 0;
                const maxDailyBookings = coordinator.coordinatorProfile?.maxDailyBookings ?? 5;
                return assignedBookings < maxDailyBookings && !conflictSet.has(coordinatorId);
            });
        }
        // 17. BUILD SAFE RESPONSE DTO Internal fields such as maxDailyBookings are not exposed unless the frontend actually requires them.
        const coordinatorList = availableCoordinators.map((coordinator) => ({
            coordinatorId: coordinator._id,
            fullName: coordinator.fullName,
            profileImage: coordinator.profileImage,
            gender: coordinator.gender,
            userReference: coordinator.userReference,
            caste: coordinator.caste,
            gotra: coordinator.gotra,
            rating: {
                averageRating: coordinator.coordinatorProfile?.averageRating ?? 0,
                totalRatings: coordinator.coordinatorProfile?.totalRatings ?? 0,
            },
            experience: {
                totalCompletedBookings: coordinator.coordinatorProfile?.totalCompletedBookings ?? 0,
            },
            availabilityStatus: coordinator.coordinatorProfile?.availabilityStatus,
        }));
        // 18. RETURN RESULT
        return {
            bookingId: booking._id,
            bookingLocationIds: locationIds,
            // Date for which this coordinator list was calculated.
            scheduledAt: targetScheduledAt ?? null,
            // Indicates whether the caller supplied another date while selecting coordinator for rescheduling.
            isRescheduleSelection: Boolean(options.scheduledAt),
            // Booking/customer preferences.
            bookingPreferences: {
                caste: booking.customerDetails?.caste,
                gotra: booking.customerDetails?.gotra,
            },
            // These values came from ADMIN configuration, not from user query parameters.
            selectionConfiguration: {
                matchCaste: coordinatorConfig.matchCaste,
                matchGotra: coordinatorConfig.matchGotra,
                minRating: coordinatorConfig.minRating,
                minCompletedBookings: coordinatorConfig.minCompletedBookings,
                autoAssignmentEnabled: coordinatorConfig.autoAssignmentEnabled,
                sortBy: coordinatorConfig.sortBy,
                sortOrder: coordinatorConfig.sortOrder,
            },
            // Request-specific information stays separate from admin configuration.
            requestContext: {
                scheduledAt: options.scheduledAt ?? null,
                isReassignmentSelection: isActiveReassignment,
                reassignmentRequestedByRole: isActiveReassignment
                    ? activeReassignment?.requestedByRole
                    : null,
                maxCoordinatorRequests: maxManualRequests,
                sentCoordinatorRequests: maxManualRequests !== null ? manualRequestCount : null,
                remainingCoordinatorRequests: maxManualRequests !== null ? Math.max(maxManualRequests - manualRequestCount, 0) : null,
                automaticFallbackStarted,
            },
            assignmentStatus: booking.assignment?.status,
            assignmentExpiresAt: booking.assignment?.assignmentExpiresAt,
            total: coordinatorList.length,
            coordinators: coordinatorList,
        };
    }
    static async selectCoordinator(params) {
        const { bookingId, coordinatorId, selectedBy, assignmentType, scheduledAt, rescheduleReason } = params;
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.payment.status !== "PAID") {
            throw new Error("Booking payment must be paid before coordinator selection");
        }
        if (!["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"].includes(booking.status)) {
            throw new Error(`Cannot select coordinator for ${booking.status} booking`);
        }
        // Normal coordinator selection has a customer selection window. Reschedule selection is intentionally not restricted by the original assignmentExpiresAt.
        if (!scheduledAt &&
            booking.assignment?.assignmentExpiresAt &&
            booking.assignment.assignmentExpiresAt <= new Date()) {
            throw new Error("Coordinator assignment window has expired");
        }
        if (booking.execution?.startedAt || !booking.scheduledAt || booking.scheduledAt <= new Date())
            throw new Error("Booking can no longer be assigned or rescheduled");
        if (booking.assignment?.pendingReschedule && !scheduledAt)
            throw new Error("Select a coordinator for the pending reschedule date");
        const activeReassignment = booking.assignment?.reassignment;
        const isActiveReassignment = booking.status === "ASSIGNED" &&
            activeReassignment?.mode === "AUTO" &&
            ["USER", "COORDINATOR"].includes(activeReassignment.requestedByRole) &&
            ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"].includes(activeReassignment.status);
        const isOwner = booking.userId?.toString() === selectedBy;
        const isRequestingCoordinator = isActiveReassignment &&
            activeReassignment?.requestedByRole === "COORDINATOR" &&
            activeReassignment.requestedBy?.toString() === selectedBy;
        if (!isOwner && !isRequestingCoordinator) {
            throw new Error("Only the booking owner or the coordinator who requested reassignment can select a coordinator");
        }
        if (activeReassignment &&
            ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"].includes(activeReassignment.status) &&
            scheduledAt) {
            throw new Error("Booking cannot be rescheduled while reassignment is in progress");
        }
        const reassignmentRequestLimit = activeReassignment?.requestedByRole === "COORDINATOR"
            ? MAX_REASSIGNMENT_COORDINATOR_REQUESTS
            : MAX_REASSIGNMENT_USER_REQUESTS;
        if (booking.status === "ASSIGNED" && !scheduledAt && !isActiveReassignment) {
            throw new Error("Coordinator cannot be changed directly for an assigned booking");
        }
        if (isActiveReassignment && assignmentType !== "MANUAL") {
            throw new Error("Reassignment coordinator selection must be manual");
        }
        // DETERMINE TARGET SCHEDULE Normal assignment: booking.scheduledAt Reschedule: params.scheduledAt
        let targetScheduledAt = booking.scheduledAt;
        const isRescheduleSelection = Boolean(scheduledAt);
        if (scheduledAt) {
            const requestedSchedule = new Date(scheduledAt);
            if (Number.isNaN(requestedSchedule.getTime())) {
                throw new Error("Invalid scheduled date");
            }
            if (requestedSchedule <= new Date()) {
                throw new Error("Scheduled date must be in the future");
            }
            if (!rescheduleReason?.trim()) {
                throw new Error("Reschedule reason is required");
            }
            if (+requestedSchedule === +booking.scheduledAt)
                throw new Error("Reschedule date must be different from current date");
            if (String(booking.assignment?.assignedCoordinatorId) === coordinatorId)
                throw new Error("Use direct reschedule to retain the current coordinator");
            targetScheduledAt = requestedSchedule;
        }
        if (!targetScheduledAt) {
            throw new Error("Booking schedule is required before selecting a coordinator");
        }
        const currentRound = booking.assignment?.currentRound ?? 1;
        const currentRoundRequests = (booking.assignment?.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === currentRound);
        if (isActiveReassignment) {
            const manualRequestCount = currentRoundRequests.filter((request) => request.assignmentType === "MANUAL").length;
            if (manualRequestCount >= reassignmentRequestLimit) {
                throw new Error(`You can send reassignment requests to a maximum of ${reassignmentRequestLimit} coordinators`);
            }
            const automaticFallbackStarted = currentRoundRequests.some((request) => request.assignmentType === "AUTO");
            if (automaticFallbackStarted) {
                throw new Error("Automatic replacement assignment has already started");
            }
        }
        if (isRescheduleSelection) {
            const pendingReschedule = booking.assignment?.pendingReschedule;
            const sameRescheduleRound = pendingReschedule &&
                pendingReschedule.assignmentRound === currentRound &&
                pendingReschedule.requestedScheduledAt?.getTime() === targetScheduledAt.getTime();
            if (sameRescheduleRound) {
                const manualRequestCount = currentRoundRequests.filter((request) => request.assignmentType === "MANUAL").length;
                if (manualRequestCount >= MAX_RESCHEDULE_USER_REQUESTS) {
                    throw new Error(`You can send reschedule requests to a maximum of ${MAX_RESCHEDULE_USER_REQUESTS} coordinators`);
                }
                const automaticFallbackStarted = currentRoundRequests.some((request) => request.assignmentType === "AUTO");
                if (automaticFallbackStarted) {
                    throw new Error("Automatic coordinator assignment has already started for this reschedule");
                }
            }
        }
        // CHECK IF COORDINATOR ALREADY RECEIVED THIS REQUEST getRequestedCoordinatorIds() is: - assignment-round aware - target-date aware Therefore an old coordinator from an earlier assignment round can become eligible again.
        const requestedCoordinatorIds = this.getRequestedCoordinatorIds(booking, targetScheduledAt);
        const alreadyRequested = requestedCoordinatorIds.some((id) => id.toString() === coordinatorId);
        if (alreadyRequested) {
            throw new Error("This coordinator has already received this booking request");
        }
        // REVALIDATE SELECTED COORDINATOR Never trust only the coordinator list returned earlier. Their availability may have changed between listing and selection.
        const locationIds = this.getBookingLocationIds(booking);
        const coordinator = await User.findOne({
            _id: coordinatorId,
            role: Role.COORDINATOR,
            isActive: true,
            isDocumentVerified: true,
            "coordinatorProfile.approvalStatus": "APPROVED",
            "coordinatorProfile.availabilityStatus": "AVAILABLE",
            "coordinatorProfile.unavailableDates": this.buildCoordinatorUnavailableDateFilter(targetScheduledAt),
            "coordinatorProfile.serviceableLocations.locationId": { $all: locationIds },
        });
        if (!coordinator) {
            throw new Error("Selected coordinator is not available for the selected booking date");
        }
        // CHECK CAPACITY ON TARGET DATE
        if (!(await this.hasCoordinatorCapacity(booking, coordinator, targetScheduledAt)))
            throw new Error("Coordinator has reached capacity or has a conflicting slot");
        // USER REASSIGNMENT MANUAL REQUEST A remains assigned. B/C/D can all have PENDING requests (maximum 3). First acceptance wins.
        if (isActiveReassignment) {
            const updatedBooking = await this.assignReplacementCoordinatorRequest({
                booking,
                coordinatorId,
                requestedBy: selectedBy,
                assignmentType: "MANUAL",
            });
            await this.invalidateBookingCache(bookingId);
            const sentCoordinatorRequests = (updatedBooking.assignment?.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === (updatedBooking.assignment?.currentRound ?? 1) &&
                request.assignmentType === "MANUAL").length;
            return {
                bookingId: updatedBooking._id,
                bookingReference: updatedBooking.bookingReference,
                bookingStatus: updatedBooking.status,
                assignmentStatus: updatedBooking.assignment?.status,
                coordinatorId,
                assignmentRound: updatedBooking.assignment?.currentRound,
                isReassignmentSelection: true,
                requestedByRole: activeReassignment?.requestedByRole,
                sentCoordinatorRequests,
                maxCoordinatorRequests: reassignmentRequestLimit,
                remainingCoordinatorRequests: Math.max(reassignmentRequestLimit - sentCoordinatorRequests, 0),
                message: "Reassignment request sent successfully. The current coordinator remains assigned until one replacement coordinator accepts.",
            };
        }
        // PREPARE RESCHEDULE COORDINATOR CHANGE
        let previousScheduledAt;
        if (isRescheduleSelection && targetScheduledAt) {
            booking.assignment ??= { status: "NOT_STARTED", currentRound: 1, requests: [] };
            booking.assignment.currentRound ??= 1;
            const existingPendingReschedule = booking.assignment.pendingReschedule;
            const samePendingSchedule = existingPendingReschedule?.requestedScheduledAt?.getTime() === targetScheduledAt.getTime();
            // NEW RESCHEDULE SELECTION ROUND Example: Original: Coordinator A accepted Date 1 User wants Date 2. A is unavailable. User now chooses Coordinator B. This starts a NEW assignment round.
            if (!samePendingSchedule) {
                const previousRound = booking.assignment.currentRound ?? 1;
                const previousCoordinatorId = booking.assignment.assignedCoordinatorId;
                previousScheduledAt = booking.scheduledAt;
                // Retain old ACCEPTED coordinator/date until replacement acceptance.
                // Only abandoned PENDING requests are closed.
                this.closePending(booking, "RESCHEDULE_COORDINATOR_CHANGE");
                // Start the assignment round for the requested new date.
                booking.assignment.currentRound = previousRound + 1;
                booking.assignment.pendingReschedule = {
                    ...(previousScheduledAt ? { previousScheduledAt } : {}),
                    ...(previousCoordinatorId ? { previousCoordinatorId } : {}),
                    requestedScheduledAt: targetScheduledAt,
                    reason: rescheduleReason.trim(),
                    requestedBy: new Types.ObjectId(selectedBy),
                    requestedAt: new Date(),
                    assignmentRound: booking.assignment.currentRound,
                };
            }
            else {
                // SAME RESCHEDULE ROUND Example: B was selected for Date 2. B rejected/timed out. User now selects C for SAME Date 2. Do NOT increment currentRound again. Do NOT recreate pendingReschedule.
                previousScheduledAt = existingPendingReschedule?.previousScheduledAt;
            }
            // Original manual selection deadline is no longer relevant during reschedule. Use booking.set() so Mongoose correctly tracks the nested unset.
            booking.set("assignment.assignmentExpiresAt", undefined);
        }
        // CREATE NEW ASSIGNMENT REQUEST assignCoordinatorRequest(): - creates a PENDING request - clears any previous active coordinator fields - sets assignment.status = PENDING_RESPONSE - sets booking.status = ASSIGNMENT_PENDING - creates BOOKING_ASSIGNMENT_REQUESTED outbox event It does NOT make the selected coordinator assigned immediately. assignedCoordinatorId is populated only when respondToAssignment() successfully accepts the coordinator's request.
        const updatedBooking = await this.assignCoordinatorRequest({
            booking,
            coordinatorId,
            selectedBy,
            assignmentType,
            scheduledAt: targetScheduledAt,
        });
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: updatedBooking._id,
            bookingReference: updatedBooking.bookingReference,
            bookingStatus: updatedBooking.status,
            assignmentStatus: updatedBooking.assignment?.status,
            coordinatorId,
            assignmentRound: updatedBooking.assignment?.currentRound,
            isRescheduleSelection,
            previousScheduledAt: previousScheduledAt ?? null,
            scheduledAt: targetScheduledAt,
            responseDeadlineAt: updatedBooking.assignment?.requests?.at(-1)?.responseDeadlineAt,
            assignmentExpiresAt: updatedBooking.assignment?.assignmentExpiresAt,
            ...(isRescheduleSelection
                ? {
                    maxCoordinatorRequests: MAX_RESCHEDULE_USER_REQUESTS,
                    sentCoordinatorRequests: (updatedBooking.assignment?.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === (updatedBooking.assignment?.currentRound ?? 1) &&
                        request.assignmentType === "MANUAL").length,
                }
                : {}),
            message: isRescheduleSelection
                ? "Coordinator request sent for reschedule. You may send requests to up to 3 coordinators; the first acceptance will complete the reschedule."
                : "Coordinator selected successfully",
        };
    }
    static async respondToAssignment(params) {
        const { bookingId, coordinatorId, action, reason } = params;
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Types.ObjectId.isValid(coordinatorId)) {
            throw new Error("Invalid coordinator ID");
        }
        if (!["ACCEPT", "REJECT"].includes(action)) {
            throw new Error("Invalid assignment action");
        }
        const session = await mongoose.startSession();
        let postCommitError = null;
        let shouldInvalidateCache = false;
        // Chat will be created only after the transaction successfully commits.
        let result = {};
        try {
            await session.withTransaction(async () => {
                postCommitError = null;
                shouldInvalidateCache = false;
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking || !booking.assignment) {
                    throw new Error("Booking assignment not found");
                }
                const now = new Date();
                const currentRound = booking.assignment.currentRound ?? 1;
                const reassignment = booking.assignment.reassignment;
                const pendingReschedule = booking.assignment.pendingReschedule;
                const isRescheduleHandover = Boolean(booking.status === "ASSIGNED" &&
                    pendingReschedule?.assignmentRound === currentRound &&
                    booking.assignment.assignedCoordinatorId);
                if (booking.payment.status !== "PAID")
                    throw new Error("Booking payment is not paid");
                const isReplacementRequest = Boolean(reassignment &&
                    reassignment.status === "REPLACEMENT_REQUESTED" &&
                    reassignment.assignmentRound === currentRound &&
                    (reassignment.mode === "AUTO" ||
                        reassignment.replacementCoordinatorId?.toString() === coordinatorId));
                // NORMAL / RESCHEDULE booking must be ASSIGNMENT_PENDING. REASSIGNMENT booking intentionally stays ASSIGNED until replacement coordinator accepts.
                if (!isReplacementRequest &&
                    !isRescheduleHandover &&
                    booking.status !== "ASSIGNMENT_PENDING") {
                    throw new Error(`Cannot respond to assignment for ${booking.status} booking`);
                }
                if (isReplacementRequest && booking.status !== "ASSIGNED") {
                    throw new Error("Booking is no longer available for reassignment");
                }
                const currentRequest = booking.assignment.requests
                    ?.slice()
                    .reverse()
                    .find((request) => request.coordinatorId.toString() === coordinatorId &&
                    request.status === "PENDING" &&
                    (request.assignmentRound ?? 1) === currentRound);
                if (!currentRequest) {
                    throw new Error("Pending assignment request not found");
                }
                // REASSIGNMENT CANNOT CONTINUE AFTER EXECUTION STARTED
                if ((isReplacementRequest || isRescheduleHandover) && booking.execution?.startedAt) {
                    this.clearHandover(booking, "Booking execution already started", now);
                    await booking.save({ session });
                    shouldInvalidateCache = true;
                    postCommitError = new Error("Booking execution has already started and reassignment is no longer available");
                    return;
                }
                // RESPONSE DEADLINE EXPIRED
                if (currentRequest.responseDeadlineAt <= now) {
                    currentRequest.status = "EXPIRED";
                    currentRequest.respondedAt = now;
                    if (isReplacementRequest) {
                        this.handleFailedReassignmentAttempt(booking, "Replacement coordinator response deadline expired");
                    }
                    else {
                        const hasOtherPending = booking.assignment.requests.some((request) => request.status === "PENDING" && (request.assignmentRound ?? 1) === currentRound);
                        booking.assignment.status = isRescheduleHandover
                            ? "ACCEPTED"
                            : hasOtherPending
                                ? "PENDING_RESPONSE"
                                : "PENDING_SELECTION";
                        booking.status = isRescheduleHandover ? "ASSIGNED" : "ASSIGNMENT_PENDING";
                    }
                    await booking.save({ session });
                    await this.bookingNotice(booking, `REQUEST_EXPIRED:${coordinatorId}`, "A coordinator request expired. The booking remains available for recovery.", session);
                    shouldInvalidateCache = true;
                    postCommitError = new Error("Coordinator response deadline has expired");
                    return;
                }
                currentRequest.respondedAt = now;
                // REJECT
                if (action === "REJECT") {
                    currentRequest.status = "REJECTED";
                    const trimmedReason = reason?.trim();
                    if (trimmedReason) {
                        currentRequest.rejectionReason = trimmedReason;
                    }
                    if (isReplacementRequest) {
                        this.handleFailedReassignmentAttempt(booking, trimmedReason
                            ? `Replacement coordinator rejected: ${trimmedReason}`
                            : "Replacement coordinator rejected the reassignment");
                    }
                    else {
                        const hasOtherPending = booking.assignment.requests.some((request) => request.status === "PENDING" && (request.assignmentRound ?? 1) === currentRound);
                        booking.assignment.status = isRescheduleHandover
                            ? "ACCEPTED"
                            : hasOtherPending
                                ? "PENDING_RESPONSE"
                                : "PENDING_SELECTION";
                        booking.status = isRescheduleHandover ? "ASSIGNED" : "ASSIGNMENT_PENDING";
                    }
                    await booking.save({ session });
                    await this.bookingNotice(booking, `REQUEST_REJECTED:${coordinatorId}`, "A coordinator declined the booking request. Further selection may be available.", session);
                    shouldInvalidateCache = true;
                    result = {
                        bookingId: booking._id,
                        bookingStatus: booking.status,
                        assignmentStatus: booking.assignment.status,
                        rejectedCoordinatorId: coordinatorId,
                        assignmentRound: currentRound,
                        reassignment: booking.assignment.reassignment ?? null,
                    };
                    return;
                }
                // ACCEPT-TIME AVAILABILITY CHECK
                const requestScheduledAt = currentRequest.scheduledAt ??
                    booking.assignment?.pendingReschedule?.requestedScheduledAt ??
                    booking.scheduledAt;
                if (!requestScheduledAt) {
                    throw new Error("Booking schedule is missing");
                }
                const expectedSchedule = pendingReschedule?.assignmentRound === currentRound
                    ? pendingReschedule.requestedScheduledAt
                    : booking.scheduledAt;
                if (!expectedSchedule || +new Date(requestScheduledAt) !== +expectedSchedule)
                    throw new Error("Assignment request schedule is stale");
                if (isRescheduleHandover && booking.scheduledAt && booking.scheduledAt <= now)
                    throw new Error("Original service time has passed");
                if (new Date(requestScheduledAt) <= now) {
                    throw new Error("Cannot response because the booking scheduled time has already passed");
                }
                const acceptingCoordinator = await this.lockCoordinatorCapacity(booking, coordinatorId, new Date(requestScheduledAt), session, currentRequest.assignmentType === "AUTO");
                if (!acceptingCoordinator) {
                    currentRequest.status = "CANCELLED";
                    currentRequest.closureReason = "SYSTEM_CANCELLED";
                    currentRequest.respondedAt = now;
                    if (isReplacementRequest) {
                        this.handleFailedReassignmentAttempt(booking, "Replacement coordinator became unavailable for the booking date");
                    }
                    else {
                        const hasOtherPending = booking.assignment.requests.some((request) => request._id?.toString() !== currentRequest._id?.toString() &&
                            request.status === "PENDING" &&
                            (request.assignmentRound ?? 1) === currentRound);
                        booking.assignment.status = isRescheduleHandover
                            ? "ACCEPTED"
                            : hasOtherPending
                                ? "PENDING_RESPONSE"
                                : "PENDING_SELECTION";
                        booking.status = isRescheduleHandover ? "ASSIGNED" : "ASSIGNMENT_PENDING";
                    }
                    await booking.save({ session });
                    shouldInvalidateCache = true;
                    await this.bookingNotice(booking, `REQUEST_UNAVAILABLE:${coordinatorId}`, "A coordinator is no longer available for this slot. Further selection may be available.", session);
                    postCommitError = new Error("You are unavailable for this booking date");
                    return;
                }
                // REASSIGNMENT ACCEPTANCE Coordinator A remains assigned until coordinator B successfully accepts. Atomic A -> B transfer.
                if (isReplacementRequest) {
                    if (!reassignment) {
                        throw new Error("Active reassignment not found");
                    }
                    const previousCoordinatorId = reassignment.previousCoordinatorId;
                    if (!previousCoordinatorId) {
                        throw new Error("Previous coordinator not found for reassignment");
                    }
                    if (String(booking.assignment.assignedCoordinatorId) !== String(previousCoordinatorId))
                        throw new Error("Current assigned coordinator changed");
                    currentRequest.status = "ACCEPTED";
                    // First replacement acceptance wins. Other pending replacement requests become SUPERSEDED.
                    for (const request of booking.assignment.requests ?? []) {
                        if (request._id?.toString() !== currentRequest._id?.toString() &&
                            request.status === "PENDING" &&
                            (request.assignmentRound ?? 1) === currentRound) {
                            request.status = "SUPERSEDED";
                            request.closureReason = "ANOTHER_COORDINATOR_ACCEPTED";
                            request.respondedAt = now;
                        }
                    }
                    // Close previous coordinator's original accepted request.
                    for (const request of booking.assignment.requests ?? []) {
                        if (request.coordinatorId?.toString() === previousCoordinatorId.toString() &&
                            request.status === "ACCEPTED" &&
                            (request.assignmentRound ?? 1) < currentRound) {
                            request.status = "SUPERSEDED";
                            request.closureReason = "REASSIGNMENT_COMPLETED";
                        }
                    }
                    booking.status = "ASSIGNED";
                    booking.assignment.status = "ACCEPTED";
                    booking.assignment.assignedCoordinatorId = new Types.ObjectId(coordinatorId);
                    booking.set("lifecycleReview", undefined);
                    booking.assignment.assignedAt = now;
                    booking.assignment.coordinatorAcceptedAt = now;
                    reassignment.status = "COMPLETED";
                    reassignment.completedAt = now;
                    reassignment.replacementCoordinatorId = new Types.ObjectId(coordinatorId);
                    booking.set("assignment.responseDeadlineAt", undefined);
                    await booking.save({ session });
                    if (booking.userId)
                        await ChatConversationService.createForBooking({
                            bookingId,
                            userId: String(booking.userId),
                            coordinatorId,
                            session,
                        });
                    await User.updateOne({ _id: coordinatorId }, { $inc: { "coordinatorProfile.totalAssignedBookings": 1 } }, { session });
                    if (booking.userId) {
                        await OutboxService.createEvent({
                            eventId: `BOOKING.ASSIGNED:${booking._id.toString()}:${currentRound}`,
                            eventType: DOMAIN_EVENTS.BOOKING_ASSIGNED,
                            aggregateType: "BOOKING",
                            aggregateId: booking._id.toString(),
                            payload: {
                                bookingId: booking._id.toString(),
                                bookingReference: booking.bookingReference,
                                userId: booking.userId.toString(),
                                coordinatorId,
                                previousCoordinatorId: String(previousCoordinatorId),
                                scheduledAt: booking.scheduledAt ?? null,
                            },
                            session,
                        });
                        // NEW: Prepare conversation creation. Do NOT actually create the conversation inside MongoDB transaction.
                    }
                    shouldInvalidateCache = true;
                    result = {
                        bookingId: booking._id,
                        bookingReference: booking.bookingReference,
                        bookingStatus: "ASSIGNED",
                        assignmentStatus: "ACCEPTED",
                        previousCoordinatorId,
                        coordinatorId,
                        reassigned: true,
                        assignmentRound: currentRound,
                        acceptedAt: now,
                    };
                    return;
                }
                // NORMAL / RESCHEDULE ACCEPTANCE Atomically make this coordinator the winner.
                if (booking.assignment.assignedCoordinatorId && !isRescheduleHandover)
                    throw new Error("This booking has already been accepted by another coordinator");
                const previousCoordinatorId = booking.assignment.assignedCoordinatorId;
                currentRequest.status = "ACCEPTED";
                // First acceptance wins. Cancel all other pending coordinator requests.
                for (const request of booking.assignment.requests) {
                    if (request._id?.toString() !== currentRequest._id?.toString() &&
                        request.status === "PENDING" &&
                        (request.assignmentRound ?? 1) === currentRound) {
                        request.status = "SUPERSEDED";
                        request.closureReason = "ANOTHER_COORDINATOR_ACCEPTED";
                        request.respondedAt = now;
                    }
                }
                if (previousCoordinatorId) {
                    for (const request of booking.assignment.requests) {
                        if (request.status === "ACCEPTED" &&
                            String(request.coordinatorId) === String(previousCoordinatorId)) {
                            request.status = "SUPERSEDED";
                            request.closureReason = "RESCHEDULE_COORDINATOR_CHANGE";
                        }
                    }
                }
                // RESCHEDULE ACCEPTANCE
                const isPendingRescheduleForCurrentRound = Boolean(pendingReschedule && pendingReschedule.assignmentRound === currentRound);
                if (pendingReschedule && isPendingRescheduleForCurrentRound) {
                    booking.rescheduleHistory ??= [];
                    booking.rescheduleHistory.push({
                        ...(pendingReschedule.previousScheduledAt
                            ? { previousScheduledAt: pendingReschedule.previousScheduledAt }
                            : {}),
                        newScheduledAt: pendingReschedule.requestedScheduledAt,
                        reason: pendingReschedule.reason,
                        rescheduledBy: pendingReschedule.requestedBy,
                        rescheduledByRole: "USER",
                        rescheduledAt: now,
                    });
                    booking.scheduledAt = pendingReschedule.requestedScheduledAt;
                    booking.set("assignment.pendingReschedule", undefined);
                }
                // Persist accepted coordinator in document.
                booking.status = "ASSIGNED";
                booking.assignment.status = "ACCEPTED";
                booking.assignment.assignedCoordinatorId = new Types.ObjectId(coordinatorId);
                booking.set("lifecycleReview", undefined);
                booking.assignment.assignedAt = now;
                booking.assignment.coordinatorAcceptedAt = now;
                booking.set("assignment.responseDeadlineAt", undefined);
                booking.set("assignment.assignmentExpiresAt", undefined);
                await booking.save({ session });
                if (booking.userId)
                    await ChatConversationService.createForBooking({
                        bookingId,
                        userId: String(booking.userId),
                        coordinatorId,
                        session,
                    });
                await User.updateOne({ _id: coordinatorId }, { $inc: { "coordinatorProfile.totalAssignedBookings": 1 } }, { session });
                if (booking.userId) {
                    await OutboxService.createEvent({
                        eventId: `BOOKING.ASSIGNED:${booking._id.toString()}:${currentRound}`,
                        eventType: DOMAIN_EVENTS.BOOKING_ASSIGNED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: booking.userId.toString(),
                            coordinatorId,
                            ...(previousCoordinatorId
                                ? { previousCoordinatorId: String(previousCoordinatorId) }
                                : {}),
                            scheduledAt: booking.scheduledAt ?? null,
                        },
                        session,
                    });
                    // RESCHEDULE EVENT
                    if (pendingReschedule && isPendingRescheduleForCurrentRound) {
                        await OutboxService.createEvent({
                            eventId: `BOOKING.RESCHEDULED:${booking._id.toString()}:${currentRound}:${pendingReschedule.requestedScheduledAt.getTime()}`,
                            eventType: DOMAIN_EVENTS.BOOKING_RESCHEDULED,
                            aggregateType: "BOOKING",
                            aggregateId: booking._id.toString(),
                            payload: {
                                bookingId: booking._id.toString(),
                                bookingReference: booking.bookingReference,
                                userId: booking.userId.toString(),
                                coordinatorId,
                                previousScheduledAt: pendingReschedule.previousScheduledAt ?? null,
                                scheduledAt: pendingReschedule.requestedScheduledAt,
                                reason: pendingReschedule.reason,
                            },
                            session,
                        });
                    }
                    // NEW: Conversation must start immediately after acceptance.
                }
                shouldInvalidateCache = true;
                result = {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    bookingStatus: booking.status,
                    assignmentStatus: booking.assignment.status,
                    coordinatorId,
                    acceptedAt: now,
                    scheduledAt: booking.scheduledAt,
                    assignmentRound: currentRound,
                    rescheduled: isPendingRescheduleForCurrentRound,
                    reassigned: false,
                };
            });
            // TRANSACTION SUCCESSFULLY COMMITTE
            if (shouldInvalidateCache) {
                await this.invalidateBookingCache(bookingId);
            }
            // If transaction resulted in an error condition, don't create a conversation.
            if (postCommitError) {
                throw postCommitError;
            }
            return result;
        }
        finally {
            await session.endSession();
        }
    }
    static async requestReassignment(params) {
        const { bookingId, requestedBy, requestedByRole, reason } = params;
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Types.ObjectId.isValid(requestedBy)) {
            throw new Error("Invalid requester ID");
        }
        if (!reason?.trim()) {
            throw new Error("Reassignment reason is required");
        }
        const session = await mongoose.startSession();
        let result = {};
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking) {
                    throw new Error("Booking not found");
                }
                if (!["USER", "COORDINATOR", "ADMIN", "SYSTEM"].includes(requestedByRole))
                    throw new Error("Invalid reassignment role");
                if (booking.payment.status !== "PAID" || booking.assignment?.pendingReschedule)
                    throw new Error("Booking is not eligible for reassignment");
                if (booking.status !== "ASSIGNED") {
                    throw new Error("Reassignment is available only for an assigned booking");
                }
                if (booking.execution?.startedAt) {
                    throw new Error("Reassignment cannot be requested after execution starts");
                }
                if (!booking.assignment ||
                    booking.assignment.status !== "ACCEPTED" ||
                    !booking.assignment.assignedCoordinatorId) {
                    throw new Error("Booking must have an accepted coordinator before reassignment");
                }
                if (booking.assignment.reassignment &&
                    ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"].includes(booking.assignment.reassignment.status)) {
                    throw new Error("A reassignment request is already in progress");
                }
                const currentCoordinatorId = booking.assignment.assignedCoordinatorId;
                const isOwner = booking.userId?.toString() === requestedBy;
                const isAssignedCoordinator = currentCoordinatorId.toString() === requestedBy;
                const isAdmin = requestedByRole === "ADMIN";
                const isSystem = requestedByRole === "SYSTEM";
                if (requestedByRole === "USER" && !isOwner) {
                    throw new Error("Only the booking owner can request reassignment");
                }
                if (requestedByRole === "COORDINATOR" && !isAssignedCoordinator) {
                    throw new Error("Only the assigned coordinator can request reassignment");
                }
                if (!isOwner && !isAssignedCoordinator && !isAdmin && !isSystem) {
                    throw new Error("You are not authorized to request reassignment");
                }
                const now = new Date();
                if (!booking.scheduledAt || booking.scheduledAt <= now)
                    throw new Error("Reassignment cannot be requested after the scheduled time");
                if (requestedByRole === "USER" && booking.scheduledAt) {
                    const timeUntilBooking = booking.scheduledAt.getTime() - now.getTime();
                    if (timeUntilBooking <= 0) {
                        throw new Error("Reassignment cannot be requested after the scheduled booking time");
                    }
                    if (timeUntilBooking <= USER_REASSIGNMENT_CUTOFF_MS) {
                        throw new Error("Reassignment cannot be requested within 2 hours of the scheduled booking");
                    }
                }
                const previousRound = booking.assignment.currentRound ?? 1;
                // Close stale pending requests from the old round, but retain the currently accepted coordinator until a replacement accepts.
                for (const request of booking.assignment.requests ?? []) {
                    if (request.status === "PENDING") {
                        request.status = "CANCELLED";
                        request.closureReason = "REASSIGNMENT_STARTED";
                        request.respondedAt = now;
                    }
                }
                const newRound = previousRound + 1;
                booking.assignment.currentRound = newRound;
                const mode = "AUTO";
                booking.assignment.reassignment = {
                    requestedBy: new Types.ObjectId(requestedBy),
                    requestedByRole,
                    reason: reason.trim(),
                    requestedAt: now,
                    previousCoordinatorId: new Types.ObjectId(currentCoordinatorId.toString()),
                    assignmentRound: newRound,
                    mode,
                    status: "PENDING_REPLACEMENT",
                };
                booking.set("assignment.pendingReschedule", undefined);
                booking.set("assignment.assignmentExpiresAt", undefined);
                // Safe handover invariant: A remains the active coordinator until the replacement actually accepts.
                booking.status = "ASSIGNED";
                booking.assignment.status = "ACCEPTED";
                await booking.save({ session });
                await this.bookingNotice(booking, "REASSIGNMENT_REQUESTED", "Replacement coordinator requested. The current coordinator remains responsible until a replacement accepts.", session, String(currentCoordinatorId));
                result = {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    bookingStatus: booking.status,
                    assignmentStatus: booking.assignment.status,
                    currentCoordinatorId,
                    assignmentRound: booking.assignment.currentRound,
                    reassignment: booking.assignment.reassignment,
                    maxCoordinatorRequests: this.getReassignmentManualRequestLimit(requestedByRole),
                    message: `Reassignment requested successfully. You may send requests to up to ${this.getReassignmentManualRequestLimit(requestedByRole)} replacement coordinators. The current coordinator remains assigned until a replacement accepts; automatic fallback starts if the manual phase is exhausted.`,
                };
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        return result;
    }
    static async getCoordinatorBookingList(params) {
        const { coordinatorId, view, searchTerm, status, page = 1, limit = 20, sortBy, sortOrder, } = params;
        if (!Types.ObjectId.isValid(coordinatorId)) {
            throw new Error("Invalid coordinator ID");
        }
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
        const skip = (safePage - 1) * safeLimit;
        const coordinatorObjectId = new Types.ObjectId(coordinatorId);
        const query = { isDeleted: false };
        let selectFields = {};
        let sort = {};
        if (view === "REQUESTS") {
            query["payment.status"] = "PAID";
            query.$expr = {
                $anyElementTrue: [
                    {
                        $map: {
                            input: { $ifNull: ["$assignment.requests", []] },
                            as: "r",
                            in: {
                                $and: [
                                    { $eq: ["$$r.coordinatorId", coordinatorObjectId] },
                                    { $eq: ["$$r.status", "PENDING"] },
                                    {
                                        $eq: [
                                            { $ifNull: ["$$r.assignmentRound", 1] },
                                            { $ifNull: ["$assignment.currentRound", 1] },
                                        ],
                                    },
                                    { $gt: ["$$r.responseDeadlineAt", new Date()] },
                                ],
                            },
                        },
                    },
                ],
            };
            query.$or = [
                { status: "ASSIGNMENT_PENDING", "assignment.status": "PENDING_RESPONSE" },
                { status: "ASSIGNED", "assignment.reassignment.status": "REPLACEMENT_REQUESTED" },
                {
                    status: "ASSIGNED",
                    "assignment.pendingReschedule.requestedScheduledAt": { $exists: true },
                },
            ];
            const coordinator = await User.findById(coordinatorObjectId)
                .select("role isActive isDocumentVerified coordinatorProfile.approvalStatus coordinatorProfile.availabilityStatus coordinatorProfile.unavailableDates")
                .lean();
            if (!coordinator ||
                !coordinator.isActive ||
                !coordinator.isDocumentVerified ||
                coordinator.coordinatorProfile?.approvalStatus !== "APPROVED" ||
                coordinator.coordinatorProfile?.availabilityStatus !== "AVAILABLE") {
                return { view, data: [], total: 0, page: safePage, limit: safeLimit, totalPages: 0 };
            }
            const leaveRanges = (coordinator.coordinatorProfile?.unavailableDates ?? []).map(bookingRangeForLeaveLabel);
            const pending = {
                coordinatorId: coordinatorObjectId,
                status: "PENDING",
                responseDeadlineAt: { $gt: new Date() },
            };
            // Match the request schedule (which may differ from the booking during rescheduling).
            // Legacy requests without a schedule use the booking date, as in acceptance.
            if (leaveRanges.length) {
                query.$and = [
                    {
                        $or: [
                            {
                                "assignment.requests": {
                                    $elemMatch: {
                                        ...pending,
                                        scheduledAt: { $type: "date" },
                                        $and: leaveRanges.map((range) => ({ scheduledAt: { $not: range } })),
                                    },
                                },
                            },
                            {
                                "assignment.requests": { $elemMatch: { ...pending, scheduledAt: null } },
                                $nor: leaveRanges.map((range) => ({ scheduledAt: range })),
                            },
                        ],
                    },
                ];
            }
            else {
                query["assignment.requests"] = { $elemMatch: pending };
            }
            selectFields = {
                userId: 1,
                bookingReference: 1,
                customerDetails: 1,
                // Contains: SERVICE: - serviceConfiguration.serviceSnapshot - serviceConfiguration.tier - serviceConfiguration.location PACKAGE: - packageConfiguration.packageSnapshot - selectedServices[].tier - selectedServices[].location - addonServices[].tier - addonServices[].location
                entries: 1,
                scheduledAt: 1,
                assignment: 1,
                "pricing.baseAmount": 1,
                "pricing.addonAmount": 1,
                "pricing.subtotal": 1,
                "pricing.discountAmount": 1,
                "pricing.taxSummary": 1,
                "pricing.grandTotal": 1,
                // Coordinator can see what they will receive
                "pricing.coordinatorPayableAmount": 1,
                notes: 1,
                createdAt: 1,
            };
            sort = { "assignment.requests.requestedAt": sortOrder === "asc" ? 1 : -1 };
        }
        else {
            query["assignment.assignedCoordinatorId"] = coordinatorObjectId;
            query["assignment.status"] = "ACCEPTED";
            if (status) {
                query.status = status;
            }
            else {
                query.status = { $in: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] };
            }
            selectFields = {
                userId: 1,
                bookingReference: 1,
                status: 1,
                customerDetails: 1,
                // Includes complete package/service snapshot, tier and location details.
                entries: 1,
                scheduledAt: 1,
                assignment: 1,
                execution: 1,
                "pricing.baseAmount": 1,
                "pricing.addonAmount": 1,
                "pricing.subtotal": 1,
                "pricing.discountAmount": 1,
                "pricing.taxSummary": 1,
                "pricing.grandTotal": 1,
                "pricing.coordinatorPayableAmount": 1,
                completedAt: 1,
                notes: 1,
                createdAt: 1,
            };
            const allowedSortFields = new Set([
                "scheduledAt",
                "createdAt",
                "completedAt",
                "status",
                "pricing.grandTotal",
            ]);
            const safeSortBy = sortBy && allowedSortFields.has(sortBy) ? sortBy : "scheduledAt";
            sort = { [safeSortBy]: sortOrder === "desc" ? -1 : 1 };
        }
        // Apply search without replacing existing
        // coordinator eligibility and access conditions.
        const searchFilter = this.buildBookingSearchFilter(searchTerm);
        if (searchFilter) {
            query.$and = [...(query.$and ?? []), searchFilter];
        }
        // Stable pagination when primary sort values match.
        sort._id = -1;
        const [data, total] = await Promise.all([
            Booking.find(query)
                .select(selectFields)
                .populate({
                path: "userId",
                select: { fullName: 1, profileImage: 1, phoneNumber: 1, email: 1, userReference: 1 },
            })
                .sort(sort)
                .skip(skip)
                .limit(safeLimit)
                .lean(),
            Booking.countDocuments(query),
        ]);
        const formattedData = data.map((booking) => {
            const populatedUser = booking.userId && typeof booking.userId === "object" && "_id" in booking.userId
                ? booking.userId
                : null;
            const bookingEntries = booking.entries?.map((entry) => {
                if (entry.entryType === "SERVICE") {
                    const service = entry.serviceConfiguration;
                    return {
                        entryType: "SERVICE",
                        service: service
                            ? {
                                serviceId: service.serviceId,
                                name: service.serviceSnapshot?.name,
                                shortDescription: service.serviceSnapshot?.shortDescription,
                                thumbnailImage: service.serviceSnapshot?.thumbnailImage,
                                serviceReference: service.serviceSnapshot?.serviceReference,
                                serviceRole: service.serviceRole,
                                subServices: service.subServices ?? [],
                                tier: service.tier
                                    ? { tierId: service.tier.tierId, name: service.tier.name }
                                    : null,
                                location: service.location
                                    ? { locationId: service.location.locationId, name: service.location.name }
                                    : null,
                                components: service.components ?? [],
                                pricing: service.pricing,
                            }
                            : null,
                    };
                }
                if (entry.entryType === "PACKAGE") {
                    const packageConfiguration = entry.packageConfiguration;
                    const formatService = (service) => ({
                        serviceId: service.serviceId,
                        name: service.serviceSnapshot?.name,
                        shortDescription: service.serviceSnapshot?.shortDescription,
                        thumbnailImage: service.serviceSnapshot?.thumbnailImage,
                        serviceReference: service.serviceSnapshot?.serviceReference,
                        serviceRole: service.serviceRole,
                        subServices: service.subServices ?? [],
                        tier: service.tier ? { tierId: service.tier.tierId, name: service.tier.name } : null,
                        location: service.location
                            ? { locationId: service.location.locationId, name: service.location.name }
                            : null,
                        components: service.components ?? [],
                        pricing: service.pricing,
                    });
                    return {
                        entryType: "PACKAGE",
                        package: packageConfiguration
                            ? {
                                packageId: packageConfiguration.packageId,
                                name: packageConfiguration.packageSnapshot?.name,
                                shortDescription: packageConfiguration.packageSnapshot?.shortDescription,
                                thumbnailImage: packageConfiguration.packageSnapshot?.thumbnailImage,
                                packageReference: packageConfiguration.packageSnapshot?.packageReference,
                                selectedServices: packageConfiguration.selectedServices?.map(formatService) ?? [],
                                addonServices: packageConfiguration.addonServices?.map(formatService) ?? [],
                                pricing: packageConfiguration.pricing,
                            }
                            : null,
                    };
                }
                return entry;
            }) ?? [];
            const { entries: _entries, userId: _userId, ...bookingData } = booking;
            return {
                ...bookingData,
                userId: populatedUser?._id ?? booking.userId ?? null,
                user: populatedUser
                    ? {
                        userId: populatedUser._id,
                        fullName: populatedUser.fullName,
                        profileImage: populatedUser.profileImage,
                        phoneNumber: populatedUser.phoneNumber,
                        email: populatedUser.email,
                        userReference: populatedUser.userReference,
                    }
                    : null,
                entries: bookingEntries,
            };
        });
        return {
            view,
            data: formattedData,
            total,
            page: safePage,
            limit: safeLimit,
            totalPages: Math.ceil(total / safeLimit),
        };
    }
    static async processAssignmentTimeouts() {
        const now = new Date();
        const bookings = await Booking.find({
            isDeleted: false,
            status: { $in: ["ASSIGNED", "ASSIGNMENT_PENDING"] },
            "assignment.requests": {
                $elemMatch: { status: "PENDING", responseDeadlineAt: { $lte: now } },
            },
        })
            .sort({ "assignment.responseDeadlineAt": 1 })
            .limit(100)
            .select("_id");
        const result = {
            processed: 0,
            expiredRequests: 0,
            waitingForSelection: 0,
            reassignmentRetry: 0,
            reassignmentFailed: 0,
            failed: 0,
        };
        for (const candidate of bookings) {
            const session = await mongoose.startSession();
            try {
                let count = 0, changed = false;
                await session.withTransaction(async () => {
                    count = 0;
                    changed = false;
                    const booking = await Booking.findOne({
                        _id: candidate._id,
                        isDeleted: false,
                        status: { $in: ["ASSIGNED", "ASSIGNMENT_PENDING"] },
                    }).session(session);
                    if (!booking?.assignment)
                        return;
                    const round = booking.assignment.currentRound ?? 1;
                    for (const request of booking.assignment.requests) {
                        if (request.status !== "PENDING")
                            continue;
                        if (request.assignmentRound !== round || request.responseDeadlineAt <= now) {
                            request.status = request.assignmentRound === round ? "EXPIRED" : "CANCELLED";
                            request.respondedAt = now;
                            count++;
                            if (request.status === "EXPIRED")
                                await this.bookingNotice(booking, `REQUEST_EXPIRED:${request.coordinatorId}`, "A coordinator request expired. Further selection may be available.", session);
                        }
                    }
                    if (!count)
                        return;
                    const hasPending = booking.assignment.requests.some((r) => r.status === "PENDING" && (r.assignmentRound ?? 1) === round);
                    if (booking.status === "ASSIGNED" && activeHandover(booking.assignment.reassignment))
                        this.handleFailedReassignmentAttempt(booking, "Replacement coordinator response deadline expired");
                    else if (booking.status !== "ASSIGNED")
                        booking.assignment.status = hasPending ? "PENDING_RESPONSE" : "PENDING_SELECTION";
                    if (!hasPending)
                        booking.set("assignment.responseDeadlineAt", undefined);
                    await booking.save({ session });
                    changed = true;
                });
                if (changed) {
                    result.processed++;
                    result.expiredRequests += count;
                    await this.invalidateBookingCache(String(candidate._id));
                }
            }
            catch {
                result.failed++;
            }
            finally {
                await session.endSession();
            }
        }
        return result;
    }
    // A reschedule may be abandoned without changing the original accepted booking.
    static async cancelPendingReschedule(bookingId, userId) {
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({
                    _id: bookingId,
                    userId,
                    isDeleted: false,
                    status: { $in: ["ASSIGNED", "ASSIGNMENT_PENDING", "CONFIRMED"] },
                }).session(session);
                if (!booking?.assignment?.pendingReschedule)
                    throw new HttpError(409, "No pending reschedule");
                this.clearHandover(booking, "Reschedule cancelled");
                if (booking.assignment.assignedCoordinatorId) {
                    booking.status = "ASSIGNED";
                    booking.assignment.status = "ACCEPTED";
                }
                else {
                    booking.status = "CONFIRMED";
                    booking.assignment.status = "PENDING_SELECTION";
                    booking.assignment.currentRound++;
                    if (booking.scheduledAt && booking.scheduledAt > new Date())
                        booking.assignment.assignmentExpiresAt = cappedDeadline(new Date(), booking.scheduledAt, bookingPolicy.selectionMs);
                }
                await booking.save({ session });
                await this.bookingNotice(booking, "RESCHEDULE_ABORTED", "Reschedule cancelled; the original schedule has been retained.", session);
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        return { bookingId, cancelled: true };
    }
    static async getBookingExecution(params) {
        const { bookingId, userId, role } = params;
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false })
            .select({
            userId: 1,
            beneficiaryUserId: 1,
            bookingReference: 1,
            status: 1,
            scheduledAt: 1,
            assignment: 1,
            execution: 1,
            completedAt: 1,
        })
            .populate("assignment.assignedCoordinatorId", "fullName phoneNumber profileImage")
            .lean();
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (role === Role.USER) {
            const isOwner = booking.userId?.toString() === userId;
            const isBeneficiary = booking.beneficiaryUserId?.toString() === userId;
            if (!isOwner && !isBeneficiary) {
                throw new Error("You are not authorized to view this booking execution");
            }
        }
        if (role === Role.COORDINATOR) {
            const coordinator = booking.assignment?.assignedCoordinatorId;
            const coordinatorId = coordinator?._id?.toString() ?? coordinator?.toString();
            if (coordinatorId !== userId) {
                throw new Error("You are not authorized to view this booking execution");
            }
        }
        if (booking.execution?.otpVerification) {
            delete booking.execution.otpVerification.otpHash;
            delete booking.execution.otpVerification.recipientHash;
            delete booking.execution.otpVerification.requestId;
        }
        return {
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            bookingStatus: booking.status,
            scheduledAt: booking.scheduledAt,
            coordinator: booking.assignment?.assignedCoordinatorId,
            assignmentStatus: booking.assignment?.status,
            execution: booking.execution ?? {
                stage: "NOT_STARTED",
                serviceExecutions: [],
                milestones: [],
                progressPercentage: 0,
            },
            completedAt: booking.completedAt,
        };
    }
    static async markCoordinatorArrived(params) {
        const { bookingId, coordinatorId } = params;
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        if (!Types.ObjectId.isValid(coordinatorId)) {
            throw new Error("Invalid coordinator ID");
        }
        const session = await mongoose.startSession();
        let updatedBooking = null;
        try {
            await session.withTransaction(async () => {
                const initialBooking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!initialBooking) {
                    throw new Error("Booking not found");
                }
                if (initialBooking.status !== "ASSIGNED") {
                    throw new Error("Coordinator can arrive only for an assigned booking");
                }
                if (initialBooking.assignment?.assignedCoordinatorId?.toString() !== coordinatorId) {
                    throw new Error("Coordinator is not assigned to this booking");
                }
                const now = new Date();
                if (initialBooking.payment.status !== "PAID" ||
                    initialBooking.assignment?.status !== "ACCEPTED" ||
                    !canArrive(initialBooking.scheduledAt, now))
                    throw new HttpError(409, "Arrival is outside the permitted window or booking is not paid and accepted");
                // Atomically claim execution start while this coordinator is stillthe active coordinator. This prevents the race where replacement Baccepts at the same moment current coordinator A arrives.
                const arrivalClaim = await Booking.updateOne({
                    _id: initialBooking._id,
                    isDeleted: false,
                    status: "ASSIGNED",
                    "assignment.assignedCoordinatorId": new Types.ObjectId(coordinatorId),
                    $or: [{ "execution.startedAt": { $exists: false } }, { "execution.startedAt": null }],
                }, { $set: { status: "IN_PROGRESS", "execution.startedAt": now } }, { session });
                if (arrivalClaim.modifiedCount === 0) {
                    throw new Error("Booking state changed before coordinator arrival could be confirmed");
                }
                const booking = await Booking.findById(initialBooking._id).session(session);
                if (!booking) {
                    throw new Error("Booking not found after arrival claim");
                }
                // Once the responsible coordinator has atomically started execution, any unfinished reassignment is closed and its pending request can no longer be accepted.
                this.clearHandover(booking, "Current coordinator arrived and booking execution started", now);
                booking.execution ??= {
                    stage: "NOT_STARTED",
                    serviceExecutions: [],
                    milestones: [],
                    progressPercentage: 0,
                };
                if (!booking.execution.serviceExecutions ||
                    booking.execution.serviceExecutions.length === 0) {
                    const serviceExecutions = this.buildServiceExecutions(booking);
                    if (serviceExecutions.length === 0) {
                        throw new Error("Booking does not contain any executable services");
                    }
                    booking.execution.serviceExecutions = serviceExecutions;
                }
                booking.status = "IN_PROGRESS";
                booking.execution.stage = "CUSTOMER_VERIFICATION_PENDING";
                booking.set("lifecycleReview", undefined);
                booking.execution.startedAt ??= now;
                this.addMilestoneIfMissing(booking, "COORDINATOR_ARRIVED", coordinatorId);
                await booking.save({ session });
                if (booking.userId) {
                    await OutboxService.createEvent({
                        eventId: `BOOKING.STARTED:${booking._id.toString()}`,
                        eventType: DOMAIN_EVENTS.BOOKING_STARTED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: booking.userId.toString(),
                            coordinatorId,
                            startedAt: booking.execution?.startedAt ?? now,
                        },
                        session,
                    });
                }
                updatedBooking = booking;
            });
        }
        finally {
            await session.endSession();
        }
        if (!updatedBooking?.userId) {
            throw new Error("Booking user not found");
        }
        if (!updatedBooking.assignment?.assignedCoordinatorId) {
            throw new Error("Assigned coordinator not found");
        }
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: updatedBooking._id,
            bookingStatus: updatedBooking.status,
            executionStage: updatedBooking.execution.stage,
            startedAt: updatedBooking.execution.startedAt,
            serviceExecutions: updatedBooking.execution.serviceExecutions,
            milestones: updatedBooking.execution.milestones,
        };
    }
    static async verifyBookingOtp(params) {
        const { bookingId, otp, verifiedBy } = params;
        if (!/^\d{6}$/.test(otp?.trim() ?? ""))
            throw new HttpError(400, "A six-digit OTP is required");
        const session = await mongoose.startSession();
        let result, failure;
        try {
            await session.withTransaction(async () => {
                failure = undefined;
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false })
                    .select("+execution.otpVerification.otpHash")
                    .session(session);
                if (!booking)
                    throw new HttpError(404, "Booking not found");
                this.assertExecutionAccess(booking, verifiedBy, "CUSTOMER_VERIFICATION_PENDING", false);
                const verification = booking.execution.otpVerification;
                if (!verification?.requestId || !verification.otpHash || verification.status !== "PENDING")
                    throw new HttpError(409, "Request a new booking OTP");
                if (!verification.expiresAt || verification.expiresAt <= new Date()) {
                    verification.status = "EXPIRED";
                    booking.set("execution.otpVerification.otpHash", undefined);
                    failure = "Booking OTP has expired";
                }
                else if ((verification.attempts ?? 0) >= MAX_OTP_VERIFICATION_ATTEMPTS) {
                    verification.status = "FAILED";
                    booking.set("execution.otpVerification.otpHash", undefined);
                    failure = "Maximum OTP verification attempts exceeded";
                }
                else {
                    verification.attempts = (verification.attempts ?? 0) + 1;
                    if (!(await bcrypt.compare(otp.trim(), verification.otpHash))) {
                        if (verification.attempts >= MAX_OTP_VERIFICATION_ATTEMPTS) {
                            verification.status = "FAILED";
                            booking.set("execution.otpVerification.otpHash", undefined);
                        }
                        failure = "Invalid OTP";
                    }
                    else {
                        verification.status = "VERIFIED";
                        verification.verifiedAt = new Date();
                        verification.verifiedBy = new Types.ObjectId(verifiedBy);
                        booking.set("execution.otpVerification.otpHash", undefined);
                        booking.execution.stage = "SERVICE_EXECUTION";
                        this.addMilestoneIfMissing(booking, "OTP_VERIFIED", verifiedBy);
                        result = {
                            bookingId: booking._id,
                            otpStatus: verification.status,
                            executionStage: booking.execution.stage,
                            verifiedAt: verification.verifiedAt,
                        };
                    }
                }
                await booking.save({ session });
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        if (failure)
            throw new HttpError(400, failure);
        return result;
    }
    static assertExecutionAccess(booking, coordinatorId, stage, requireOtp = true) {
        if (booking.status !== "IN_PROGRESS" ||
            booking.payment?.status !== "PAID" ||
            booking.assignment?.status !== "ACCEPTED" ||
            booking.execution?.stage !== stage)
            throw new HttpError(409, "Booking is not at the required execution stage");
        if (String(booking.assignment.assignedCoordinatorId) !== coordinatorId)
            throw new HttpError(403, "Only the assigned coordinator may perform this action");
        if (requireOtp && booking.execution.otpVerification?.status !== "VERIFIED")
            throw new HttpError(409, "Customer OTP must be verified first");
    }
    static async startBookingService(params) {
        const { bookingId, executionId, startedBy } = params;
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.status !== "IN_PROGRESS") {
            throw new Error("Booking must be in progress before starting a service");
        }
        if (booking.assignment?.assignedCoordinatorId?.toString() !== startedBy) {
            throw new Error("Only the assigned coordinator can start this service");
        }
        if (booking.execution?.otpVerification?.status !== "VERIFIED") {
            throw new Error("Customer OTP must be verified before starting services");
        }
        this.assertExecutionAccess(booking, startedBy, "SERVICE_EXECUTION");
        const serviceExecution = booking.execution.serviceExecutions.find((service) => service.executionId === executionId);
        if (!serviceExecution) {
            throw new Error("Service execution not found");
        }
        if (serviceExecution.status !== "PENDING") {
            throw new Error(`Cannot start service with status ${serviceExecution.status}`);
        }
        serviceExecution.status = "IN_PROGRESS";
        serviceExecution.startedAt = new Date();
        booking.execution.stage = "SERVICE_EXECUTION";
        this.addMilestoneIfMissing(booking, "SERVICE_STARTED", startedBy);
        await booking.save();
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: booking._id,
            executionId,
            serviceId: serviceExecution.serviceId,
            status: serviceExecution.status,
            startedAt: serviceExecution.startedAt,
        };
    }
    static async completeBookingService(params) {
        const { bookingId, executionId, completedBy, notes } = params;
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.status !== "IN_PROGRESS" || !booking.execution) {
            throw new Error("Booking execution is not active");
        }
        if (booking.assignment?.assignedCoordinatorId?.toString() !== completedBy) {
            throw new Error("Only the assigned coordinator can complete this service");
        }
        this.assertExecutionAccess(booking, completedBy, "SERVICE_EXECUTION");
        const serviceExecution = booking.execution.serviceExecutions.find((service) => service.executionId === executionId);
        if (!serviceExecution) {
            throw new Error("Service execution not found");
        }
        if (serviceExecution.status !== "IN_PROGRESS") {
            throw new Error("Only an in-progress service can be completed");
        }
        serviceExecution.status = "COMPLETED";
        serviceExecution.completedAt = new Date();
        serviceExecution.completedBy = new Types.ObjectId(completedBy);
        if (notes?.trim()) {
            serviceExecution.notes = notes.trim();
        }
        booking.execution.progressPercentage = this.calculateExecutionProgress(booking.execution.serviceExecutions);
        const allServicesResolved = booking.execution.serviceExecutions.length > 0 &&
            booking.execution.serviceExecutions.every((service) => service.status === "COMPLETED" ||
                service.status === "SKIPPED" ||
                service.status === "CANCELLED");
        if (allServicesResolved) {
            this.addMilestoneIfMissing(booking, "ALL_SERVICES_COMPLETED", completedBy);
            booking.execution.stage = "FINALIZATION";
        }
        await booking.save();
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: booking._id,
            executionId,
            serviceId: serviceExecution.serviceId,
            serviceStatus: serviceExecution.status,
            progressPercentage: booking.execution.progressPercentage,
            executionStage: booking.execution.stage,
            allServicesResolved,
        };
    }
    static async skipBookingService(params) {
        const { bookingId, executionId, skippedBy, reason } = params;
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.status !== "IN_PROGRESS" || !booking.execution) {
            throw new Error("Booking execution is not active");
        }
        if (booking.assignment?.assignedCoordinatorId?.toString() !== skippedBy) {
            throw new Error("Only the assigned coordinator can skip this service");
        }
        this.assertExecutionAccess(booking, skippedBy, "SERVICE_EXECUTION");
        const serviceExecution = booking.execution.serviceExecutions.find((service) => service.executionId === executionId);
        if (!serviceExecution) {
            throw new Error("Service execution not found");
        }
        if (!["PENDING", "IN_PROGRESS"].includes(serviceExecution.status)) {
            throw new Error(`Cannot skip service with status ${serviceExecution.status}`);
        }
        serviceExecution.status = "SKIPPED";
        serviceExecution.completedAt = new Date();
        serviceExecution.completedBy = new Types.ObjectId(skippedBy);
        serviceExecution.notes = reason.trim();
        booking.execution.progressPercentage = this.calculateExecutionProgress(booking.execution.serviceExecutions);
        const allServicesResolved = booking.execution.serviceExecutions.length > 0 &&
            booking.execution.serviceExecutions.every((service) => service.status === "COMPLETED" ||
                service.status === "SKIPPED" ||
                service.status === "CANCELLED");
        if (allServicesResolved) {
            this.addMilestoneIfMissing(booking, "ALL_SERVICES_COMPLETED", skippedBy);
            booking.execution.stage = "FINALIZATION";
        }
        await booking.save();
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: booking._id,
            executionId,
            serviceStatus: serviceExecution.status,
            progressPercentage: booking.execution.progressPercentage,
            executionStage: booking.execution.stage,
            allServicesResolved,
        };
    }
    static async addBookingMilestone(params) {
        const { bookingId, code, notes, completedBy } = params;
        const allowedMilestones = [
            "CUSTOMER_DETAILS_VERIFIED",
            "DOCUMENTS_COLLECTED",
            "FAMILY_TREE_STARTED",
            "FAMILY_TREE_COMPLETED",
        ];
        if (!allowedMilestones.includes(code)) {
            throw new Error("Invalid milestone code");
        }
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false });
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.assignment?.assignedCoordinatorId?.toString() !== completedBy) {
            throw new Error("Only the assigned coordinator can update execution milestones");
        }
        this.assertExecutionAccess(booking, completedBy, "SERVICE_EXECUTION");
        if (!booking.execution)
            throw new Error("Booking execution not found");
        const alreadyCompleted = booking.execution.milestones.some((milestone) => milestone.code === code);
        if (alreadyCompleted) {
            throw new Error("Milestone has already been completed");
        }
        this.addMilestoneIfMissing(booking, code, completedBy, notes?.trim());
        await booking.save();
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: booking._id,
            code,
            executionStage: booking.execution.stage,
            milestones: booking.execution.milestones,
        };
    }
    static async completeBookingExecution(params) {
        const { bookingId, completedBy, notes, proofUrls } = params;
        const session = await mongoose.startSession();
        let result;
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).session(session);
                if (!booking) {
                    throw new Error("Booking not found");
                }
                const assignedCoordinatorId = booking.assignment?.assignedCoordinatorId;
                if (!assignedCoordinatorId) {
                    throw new Error("Assigned coordinator not found");
                }
                //CRITICAL AUTH CHECK
                if (assignedCoordinatorId.toString() !== completedBy) {
                    throw new Error("Only the assigned coordinator can complete this booking");
                }
                if (booking.assignment?.status !== "ACCEPTED") {
                    throw new Error("Booking does not have an accepted coordinator");
                }
                if (booking.status === "COMPLETED" && booking.execution?.completion) {
                    result = {
                        bookingId: booking._id,
                        bookingReference: booking.bookingReference,
                        bookingStatus: booking.status,
                        executionStage: booking.execution.stage,
                        progressPercentage: booking.execution.progressPercentage,
                        completion: booking.execution.completion,
                        completedAt: booking.completedAt,
                    };
                    return;
                }
                if (booking.status !== "IN_PROGRESS") {
                    throw new Error("Only an in-progress booking can be completed");
                }
                if (booking.payment.status !== "PAID") {
                    throw new Error("Only paid bookings can be completed");
                }
                if (!booking.execution) {
                    throw new Error("Booking execution details not found");
                }
                //OTP should have been successfullyverified.
                if (booking.execution.otpVerification?.status !== "VERIFIED") {
                    throw new Error("Customer OTP must be verified before completing booking");
                }
                const serviceExecutions = booking.execution.serviceExecutions;
                const allServicesResolved = serviceExecutions.length > 0 &&
                    serviceExecutions.every((service) => service.status === "COMPLETED" ||
                        service.status === "SKIPPED" ||
                        service.status === "CANCELLED");
                if (!allServicesResolved) {
                    throw new Error("All services must be completed, skipped, or cancelled");
                }
                if (!serviceExecutions.some((service) => service.status === "COMPLETED"))
                    throw new HttpError(409, "No completed service; manual resolution required");
                const cleanProofUrls = proofUrls
                    .filter((url) => typeof url === "string")
                    .map((url) => url.trim())
                    .filter(Boolean);
                if (cleanProofUrls.some((url) => {
                    try {
                        return new URL(url).protocol !== "https:";
                    }
                    catch {
                        return true;
                    }
                }))
                    throw new HttpError(400, "Completion proof must use valid HTTPS URLs");
                if (!cleanProofUrls.length) {
                    throw new Error("At least one completion proof is required");
                }
                const now = new Date();
                this.addMilestoneIfMissing(booking, "ALL_SERVICES_COMPLETED", completedBy);
                this.addMilestoneIfMissing(booking, "FINAL_REPORT_GENERATED", completedBy, notes?.trim());
                booking.execution.completion = {
                    notes: notes?.trim() || "",
                    proofUrls: cleanProofUrls,
                    completedBy: new Types.ObjectId(completedBy),
                    completedAt: now,
                };
                booking.status = "COMPLETED";
                booking.completedAt = now;
                booking.execution.stage = "FINISHED";
                booking.execution.finishedAt = now;
                booking.execution.progressPercentage = 100;
                // Coordinator earns the payable amount only after successful completion
                const partialExecution = serviceExecutions.some((service) => service.status !== "COMPLETED");
                const payable = booking.pricing.coordinatorPayableAmount;
                if (!Number.isFinite(payable) || payable < 0)
                    throw new Error("Invalid coordinator payable amount");
                const walletTransaction = payable > 0 && !partialExecution
                    ? await WalletService.creditCoordinatorEarning({
                        coordinatorId: assignedCoordinatorId,
                        bookingId: booking._id,
                        amount: booking.pricing.coordinatorPayableAmount,
                        session,
                    })
                    : undefined;
                booking.coordinatorSettlement = {
                    status: walletTransaction ? "CREDITED" : "NOT_CREDITED",
                    coordinatorId: assignedCoordinatorId,
                    payableAmount: payable,
                    ...(walletTransaction ? { walletTransactionId: walletTransaction._id } : {}),
                    ...(walletTransaction ? { creditedAt: now } : {}),
                    ...(!partialExecution ? { settledAt: now } : {}),
                };
                if (partialExecution) {
                    booking.lifecycleReview = { reason: "PARTIAL_EXECUTION_SETTLEMENT", flaggedAt: now };
                    await this.bookingNotice(booking, "PARTIAL_EXECUTION_SETTLEMENT", "Some services were not performed. GarunX support will review the final settlement.", session, completedBy);
                }
                await booking.save({ session });
                await ChatConversationService.closeForBooking({ bookingId, session });
                await User.updateOne({ _id: assignedCoordinatorId }, { $inc: { "coordinatorProfile.totalCompletedBookings": 1 } }, { session });
                if (booking.userId) {
                    await OutboxService.createEvent({
                        eventId: `BOOKING.COMPLETED:${booking._id.toString()}`,
                        eventType: DOMAIN_EVENTS.BOOKING_COMPLETED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: booking.userId.toString(),
                            completedAt: now,
                        },
                        session,
                    });
                }
                result = {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    bookingStatus: booking.status,
                    executionStage: booking.execution.stage,
                    progressPercentage: booking.execution.progressPercentage,
                    completion: booking.execution.completion,
                    completedAt: booking.completedAt,
                };
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        return result;
    }
    static async generateBookingOtp(params) {
        const { bookingId, coordinatorId } = params;
        const session = await mongoose.startSession();
        const requestId = crypto.randomUUID();
        const testMode = isOtpTestMode();
        let result;
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({ _id: bookingId, isDeleted: false })
                    .select("+execution.otpVerification.otpHash +execution.otpVerification.recipientHash")
                    .session(session);
                if (!booking)
                    throw new HttpError(404, "Booking not found");
                this.assertExecutionAccess(booking, coordinatorId, "CUSTOMER_VERIFICATION_PENDING", false);
                if (!booking.userId)
                    throw new HttpError(409, "Booking purchaser missing");
                const purchaser = await User.findOne({
                    _id: booking.userId,
                    role: Role.USER,
                    isActive: true,
                    isEmailVerified: true,
                })
                    .select("email")
                    .session(session);
                if (!purchaser?.email)
                    throw new HttpError(409, "Purchaser must have a verified email before OTP can be sent");
                const now = new Date();
                const previous = booking.execution.otpVerification;
                if (previous?.status === "VERIFIED")
                    throw new HttpError(409, "OTP already verified");
                const cooldown = previous?.lastSentAt && +now - +previous.lastSentAt < OTP_RESEND_COOLDOWN_MS;
                if (cooldown)
                    throw new HttpError(429, "Please wait 60 seconds before requesting another OTP");
                const resendCount = previous?.requestId ? (previous.resendCount ?? 0) : 0;
                if (resendCount >= MAX_OTP_RESENDS)
                    throw new HttpError(429, "Maximum OTP request limit reached");
                const otp = bookingOtpCode(bookingId, requestId);
                const otpHash = await bcrypt.hash(otp, 10);
                booking.execution.otpVerification = {
                    requestId,
                    recipientHash: otpRecipientHash(purchaser.email),
                    status: "PENDING",
                    otpHash,
                    generatedAt: now,
                    expiresAt: new Date(+now + BOOKING_OTP_EXPIRY_MS),
                    attempts: 0,
                    resendCount: resendCount + 1,
                    lastSentAt: now,
                };
                await booking.save({ session });
                if (!testMode)
                    await OutboxService.createEvent({
                        eventId: `BOOKING.OTP_REQUESTED:${bookingId}:${requestId}`,
                        eventType: DOMAIN_EVENTS.BOOKING_OTP_REQUESTED,
                        aggregateType: "BOOKING",
                        aggregateId: bookingId,
                        payload: { bookingId, requestId },
                        session,
                    });
                result = {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    expiresAt: booking.execution.otpVerification.expiresAt,
                    resendAvailableAt: new Date(+now + OTP_RESEND_COOLDOWN_MS),
                    resendCount: resendCount + 1,
                    remainingResends: MAX_OTP_RESENDS - resendCount - 1,
                    delivery: testMode ? "TEST_RESPONSE" : "QUEUED",
                    ...(testMode ? { otp, otpTestMode: true } : {}),
                };
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
        return result;
    }
    static async getBookingInvoice(params) {
        const { bookingId, requestedBy, requestedByRole } = params;
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false })
            .select({
            userId: 1,
            bookingReference: 1,
            status: 1,
            bookedBy: 1,
            bookingFor: 1,
            customerDetails: 1,
            entries: 1,
            pricing: 1,
            payment: 1,
            scheduledAt: 1,
            completedAt: 1,
            createdAt: 1,
        })
            .lean();
        if (!booking) {
            throw new Error("Booking not found");
        }
        // Authorization
        if (requestedByRole === Role.USER) {
            const isOwner = booking.userId?.toString() === requestedBy;
            if (!isOwner) {
                throw new Error("You are not authorized to view this invoice");
            }
        }
        else if (requestedByRole !== Role.ADMIN) {
            throw new Error("You are not authorized to view this invoice");
        }
        //  Invoice should exist only for payments that were successfully completed. PARTIAL_REFUND / REFUNDED are also allowed because the original invoice remains valid after refund. /
        const invoicePaymentStatuses = ["PAID", "PARTIAL_REFUND", "REFUNDED"];
        if (!invoicePaymentStatuses.includes(booking.payment.status)) {
            throw new Error("Invoice is not available until payment is completed");
        }
        // Do NOT expose admin commission or coordinator settlement. Information on the customer invoice.
        const pricing = {
            baseAmount: booking.pricing.baseAmount,
            addonAmount: booking.pricing.addonAmount ?? 0,
            subtotal: booking.pricing.subtotal,
            couponCode: booking.pricing.couponCode ?? null,
            discountAmount: booking.pricing.discountAmount ?? 0,
            taxSummary: booking.pricing.taxSummary,
            grandTotal: booking.pricing.grandTotal,
        };
        // Only expose payment information useful for invoice / transaction display.
        const payment = {
            status: booking.payment.status,
            paymentMethod: booking.payment.paymentMethod ?? null,
            gateway: booking.payment.gateway ?? null,
            amountPaid: booking.payment.amountPaid ?? 0,
            refundAmount: booking.payment.refundAmount ?? 0,
            currency: booking.payment.currency ?? "INR",
            paidAt: booking.payment.paidAt ?? null,
            refundedAt: booking.payment.refundedAt ?? null,
            providerOrderId: booking.payment.providerOrderId ?? null,
            providerPaymentId: booking.payment.providerPaymentId ?? null,
        };
        return {
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            bookingStatus: booking.status,
            bookedAt: booking.createdAt,
            scheduledAt: booking.scheduledAt ?? null,
            completedAt: booking.completedAt ?? null,
            bookingFor: booking.bookingFor,
            customer: {
                name: booking.customerDetails?.name ?? null,
                email: booking.customerDetails?.email ?? null,
                phone: booking.customerDetails?.phone ?? null,
                address: booking.customerDetails?.address ?? null,
            },
            items: booking.entries,
            pricing,
            payment,
        };
    }
    static async createBeneficiaryAccess(bookingId) {
        if (!Types.ObjectId.isValid(bookingId)) {
            throw new Error("Invalid booking ID");
        }
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false }).select("+beneficiaryAccess.tokenHash");
        if (!booking) {
            throw new Error("Booking not found");
        }
        if (booking.bookingFor !== "OTHER" ||
            booking.payment.status !== "PAID" ||
            ["CANCELLED", "EXPIRED"].includes(booking.status)) {
            return null;
        }
        const email = booking.customerDetails?.email?.trim().toLowerCase();
        const phone = booking.customerDetails?.phone?.trim();
        if (!email && !phone) {
            throw new Error("Email or phone is required for OTHER booking");
        }
        // Do not grant booking access based on an unverified or ambiguous identity.
        const identityConditions = [];
        if (email)
            identityConditions.push({ email, isEmailVerified: true });
        if (phone)
            identityConditions.push({ phoneNumber: phone, verifiedPhoneNumber: phone });
        const matches = await User.find({ role: Role.USER, isActive: true, $or: identityConditions })
            .select("_id")
            .limit(2)
            .lean();
        if (matches.length === 1 && !booking.beneficiaryUserId)
            booking.beneficiaryUserId = matches[0]._id;
        if (matches.length > 1)
            throw new Error("Beneficiary identity conflict; review required");
        const now = new Date();
        // Don't generate another token while the existing browser-access link is still active.
        const hasActiveToken = !!booking.beneficiaryAccess?.tokenHash &&
            !!booking.beneficiaryAccess?.expiresAt &&
            booking.beneficiaryAccess.expiresAt > now;
        if (hasActiveToken) {
            // Save beneficiaryUserId in case the account became available after the original link was generated.
            await booking.save();
            return {
                bookingId: booking._id,
                bookingReference: booking.bookingReference,
                token: null,
                tokenCreated: false,
                beneficiaryUserId: booking.beneficiaryUserId ?? null,
                expiresAt: booking.beneficiaryAccess?.expiresAt ?? null,
            };
        }
        // No active access token exists. Create a new browser-access link.
        const { token, tokenHash } = this.generateBeneficiaryAccessToken();
        booking.beneficiaryAccess = {
            tokenHash,
            createdAt: now,
            expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        };
        await booking.save();
        await this.invalidateBookingCache(bookingId);
        return {
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            token,
            tokenCreated: true,
            beneficiaryUserId: booking.beneficiaryUserId ?? null,
            expiresAt: booking.beneficiaryAccess.expiresAt,
        };
    }
    static async getBeneficiaryBooking(token) {
        if (!token?.trim()) {
            throw new Error("Booking access token is required");
        }
        const tokenHash = this.hashBeneficiaryAccessToken(token.trim());
        const booking = await Booking.findOne({
            bookingFor: "OTHER",
            isDeleted: false,
            "beneficiaryAccess.tokenHash": tokenHash,
            "beneficiaryAccess.expiresAt": { $gt: new Date() },
        })
            .select("+beneficiaryAccess.tokenHash")
            .lean();
        if (!booking) {
            throw new Error("Booking link is invalid or expired");
        }
        // Return only what beneficiary should see. Do NOT expose payment gateway internals, purchaser userId, admin notes, etc.
        return {
            bookingId: booking._id,
            bookingReference: booking.bookingReference,
            status: booking.status,
            customerDetails: booking.customerDetails,
            entries: booking.entries,
            scheduledAt: booking.scheduledAt ?? null,
            assignment: {
                status: booking.assignment?.status,
                assignedCoordinatorId: booking.assignment?.assignedCoordinatorId ?? null,
            },
            execution: booking.execution ?? null,
            createdAt: booking.createdAt,
            completedAt: booking.completedAt ?? null,
        };
    }
    static async linkBeneficiaryBookingsToUser(userId) {
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const user = await User.findOne({ _id: userId, role: Role.USER })
            .select("_id email phoneNumber isEmailVerified verifiedPhoneNumber")
            .lean();
        if (!user) {
            throw new Error("User not found");
        }
        const email = user.isEmailVerified === true ? user.email?.trim().toLowerCase() : undefined;
        const phone = user.phoneNumber && user.verifiedPhoneNumber === user.phoneNumber
            ? user.phoneNumber.trim()
            : undefined;
        const identityConditions = [];
        if (email) {
            identityConditions.push({ "customerDetails.email": email });
        }
        if (phone) {
            identityConditions.push({ "customerDetails.phone": phone });
        }
        if (identityConditions.length === 0) {
            return { linkedCount: 0 };
        }
        const result = await Booking.updateMany({
            bookingFor: "OTHER",
            isDeleted: false,
            "payment.status": { $in: ["PAID", "PARTIAL_REFUND", "REFUNDED"] },
            $and: [
                { $or: identityConditions },
                {
                    $or: [
                        { beneficiaryUserId: { $exists: false } },
                        { beneficiaryUserId: null },
                        { beneficiaryUserId: user._id },
                    ],
                },
            ],
        }, { $set: { beneficiaryUserId: user._id } });
        if (result.modifiedCount > 0) {
            await this.invalidateBookingCache();
        }
        return { linkedCount: result.modifiedCount };
    }
    static async processPostPaymentFollowups() {
        const now = new Date();
        const candidates = await Booking.find({
            isDeleted: false,
            "payment.status": "PAID",
            status: { $in: ["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED", "IN_PROGRESS", "COMPLETED"] },
            "payment.postPaymentCompletedAt": { $exists: false },
            $or: [
                { "payment.postPaymentNextAt": { $exists: false } },
                { "payment.postPaymentNextAt": { $lte: now } },
            ],
        })
            .select("_id userId bookingFor")
            .sort({ "payment.paidAt": 1, _id: 1 })
            .limit(20)
            .lean();
        let processed = 0, failed = 0;
        for (const candidate of candidates) {
            const bookingId = String(candidate._id);
            try {
                if (candidate.bookingFor === "OTHER")
                    await this.createBeneficiaryAccess(bookingId);
                if (candidate.userId)
                    await ReferralRewardService.processReferralReward(String(candidate.userId), bookingId);
                await Booking.updateOne({ _id: candidate._id, "payment.status": "PAID" }, {
                    $set: { "payment.postPaymentCompletedAt": new Date() },
                    $unset: { "payment.postPaymentNextAt": "" },
                });
                processed++;
            }
            catch {
                failed++;
                await Booking.updateOne({ _id: candidate._id, "payment.postPaymentCompletedAt": { $exists: false } }, { $set: { "payment.postPaymentNextAt": new Date(Date.now() + 300_000) } });
            }
        }
        return { processed, failed };
    }
    // A missed arrival, a stalled execution or an inactive coordinator needs a
    // human decision. Never infer a refund or silently credit an unperformed ritual.
    static async processBookingExceptions() {
        const now = new Date();
        const candidates = await Booking.find({
            isDeleted: false,
            "payment.status": "PAID",
            "lifecycleReview.flaggedAt": { $exists: false },
            status: { $in: ["ASSIGNED", "IN_PROGRESS"] },
            $or: [
                { status: "ASSIGNED", scheduledAt: { $lte: new Date(+now - bookingPolicy.noShowGraceMs) } },
                {
                    status: "IN_PROGRESS",
                    "execution.startedAt": { $lte: new Date(+now - bookingPolicy.staleExecutionMs) },
                    $or: [
                        { lifecycleReviewResumeAt: { $exists: false } },
                        { lifecycleReviewResumeAt: { $lte: new Date(+now - bookingPolicy.staleExecutionMs) } },
                    ],
                },
            ],
        })
            .select("_id")
            .sort({ scheduledAt: 1, _id: 1 })
            .limit(100)
            .lean();
        let flagged = 0, failed = 0;
        for (const candidate of candidates) {
            const session = await mongoose.startSession();
            try {
                await session.withTransaction(async () => {
                    const booking = await Booking.findOne({
                        _id: candidate._id,
                        isDeleted: false,
                        "payment.status": "PAID",
                        "lifecycleReview.flaggedAt": { $exists: false },
                    }).session(session);
                    if (!booking)
                        return;
                    const missedArrival = booking.status === "ASSIGNED" &&
                        booking.scheduledAt &&
                        +booking.scheduledAt <= +now - bookingPolicy.noShowGraceMs;
                    const stalled = booking.status === "IN_PROGRESS" &&
                        booking.execution?.startedAt &&
                        +booking.execution.startedAt <= +now - bookingPolicy.staleExecutionMs &&
                        (!booking.lifecycleReviewResumeAt ||
                            +booking.lifecycleReviewResumeAt <= +now - bookingPolicy.staleExecutionMs);
                    if (!missedArrival && !stalled)
                        return;
                    booking.lifecycleReview = {
                        reason: missedArrival ? "MISSED_ARRIVAL" : "STALLED_EXECUTION",
                        flaggedAt: now,
                    };
                    if (missedArrival)
                        this.clearHandover(booking, "Original schedule and arrival grace period elapsed", now);
                    await booking.save({ session });
                    await this.bookingNotice(booking, "ACTION_REQUIRED", "Your booking requires follow-up. Please contact GarunX support.", session, booking.assignment?.assignedCoordinatorId?.toString());
                });
                flagged++;
                await this.invalidateBookingCache(String(candidate._id));
            }
            catch {
                failed++;
            }
            finally {
                await session.endSession();
            }
        }
        // Bounded, separate query for coordinators who have lost operational eligibility.
        const inactive = await Booking.aggregate([
            {
                $match: {
                    isDeleted: false,
                    status: "ASSIGNED",
                    "payment.status": "PAID",
                    scheduledAt: { $gt: now },
                    "lifecycleReview.flaggedAt": { $exists: false },
                    "assignment.pendingReschedule": { $exists: false },
                    "assignment.reassignment.status": {
                        $nin: ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"],
                    },
                },
            },
            {
                $lookup: {
                    from: User.collection.name,
                    localField: "assignment.assignedCoordinatorId",
                    foreignField: "_id",
                    as: "coordinator",
                },
            },
            {
                $match: {
                    $nor: [
                        {
                            coordinator: {
                                $elemMatch: {
                                    role: Role.COORDINATOR,
                                    isActive: true,
                                    isDocumentVerified: true,
                                    "coordinatorProfile.approvalStatus": "APPROVED",
                                },
                            },
                        },
                    ],
                },
            },
            { $sort: { scheduledAt: 1, _id: 1 } },
            { $limit: 50 },
            { $project: { _id: 1, "assignment.assignedCoordinatorId": 1 } },
        ]);
        for (const candidate of inactive) {
            try {
                const session = await mongoose.startSession();
                try {
                    await session.withTransaction(async () => {
                        const booking = await Booking.findOne({
                            _id: candidate._id,
                            status: "ASSIGNED",
                            "assignment.assignedCoordinatorId": candidate.assignment?.assignedCoordinatorId,
                            "payment.status": "PAID",
                            "lifecycleReview.flaggedAt": { $exists: false },
                        }).session(session);
                        if (!booking ||
                            activeHandover(booking.assignment?.reassignment) ||
                            booking.assignment?.pendingReschedule)
                            return;
                        const eligible = booking.assignment?.assignedCoordinatorId &&
                            (await User.exists({
                                _id: booking.assignment.assignedCoordinatorId,
                                role: Role.COORDINATOR,
                                isActive: true,
                                isDocumentVerified: true,
                                "coordinatorProfile.approvalStatus": "APPROVED",
                            }).session(session));
                        if (eligible)
                            return;
                        booking.lifecycleReview = { reason: "COORDINATOR_INELIGIBLE", flaggedAt: now };
                        await booking.save({ session });
                        await this.bookingNotice(booking, "COORDINATOR_INELIGIBLE", "Your assigned coordinator requires review. GarunX support must confirm a replacement.", session);
                    });
                }
                finally {
                    await session.endSession();
                }
                await this.invalidateBookingCache(String(candidate._id));
                flagged++;
            }
            catch {
                failed++;
            }
        }
        return { flagged, failed };
    }
    static async failHandover(bookingId, reason, expectedRound) {
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const booking = await Booking.findOne({
                    _id: bookingId,
                    isDeleted: false,
                    status: { $in: ["ASSIGNED", "ASSIGNMENT_PENDING"] },
                }).session(session);
                if (!booking?.assignment ||
                    booking.assignment.currentRound !== expectedRound ||
                    (!activeHandover(booking.assignment.reassignment) &&
                        !booking.assignment.pendingReschedule))
                    return;
                const wasReschedule = !!booking.assignment.pendingReschedule;
                this.clearHandover(booking, reason);
                if (booking.assignment.assignedCoordinatorId) {
                    booking.status = "ASSIGNED";
                    booking.assignment.status = "ACCEPTED";
                }
                else {
                    booking.status = "CONFIRMED";
                    booking.assignment.status = "PENDING_SELECTION";
                    booking.assignment.currentRound++;
                    if (booking.scheduledAt && booking.scheduledAt > new Date())
                        booking.assignment.assignmentExpiresAt = cappedDeadline(new Date(), booking.scheduledAt, bookingPolicy.selectionMs);
                }
                await booking.save({ session });
                await this.bookingNotice(booking, wasReschedule ? "RESCHEDULE_FAILED" : "REASSIGNMENT_FAILED", reason + ". The original booking has been retained.", session);
            });
        }
        finally {
            await session.endSession();
        }
        await this.invalidateBookingCache(bookingId);
    }
    static async processAutoAssignments() {
        const now = new Date();
        const bookings = await Booking.find({
            isDeleted: false,
            "payment.status": "PAID",
            $or: [
                // NORMAL INITIAL / RESCHEDULE RETRY ASSIGNMENT
                {
                    status: { $in: ["CONFIRMED", "ASSIGNMENT_PENDING"] },
                    $or: [
                        {
                            "assignment.status": "PENDING_SELECTION",
                            "assignment.assignmentExpiresAt": { $lte: now },
                            "assignment.requests": { $size: 0 },
                        },
                        {
                            "assignment.status": "PENDING_SELECTION",
                            "assignment.requests.0": { $exists: true },
                        },
                    ],
                },
                {
                    status: "ASSIGNED",
                    "assignment.pendingReschedule.requestedScheduledAt": { $exists: true },
                },
                // SAFE USER/AUTO REASSIGNMENT FALLBACK Current coordinator remains assigned.
                {
                    status: "ASSIGNED",
                    "assignment.status": "ACCEPTED",
                    "assignment.reassignment.status": "PENDING_REPLACEMENT",
                    "assignment.reassignment.mode": "AUTO",
                },
            ],
        })
            .sort({ scheduledAt: 1, _id: 1 })
            .limit(100);
        const result = {
            processed: 0,
            assigned: 0,
            reassignmentRequests: 0,
            reassignmentFailed: 0,
            waitingForUserSelection: 0,
            noCoordinatorAvailable: 0,
            skipped: 0,
            failed: 0,
        };
        for (const booking of bookings) {
            try {
                if (!booking.assignment) {
                    result.skipped += 1;
                    continue;
                }
                const reassignment = booking.assignment.reassignment;
                const round = booking.assignment.currentRound ?? 1;
                const livePending = booking.assignment.requests.some((r) => r.status === "PENDING" && (r.assignmentRound ?? 1) === round);
                if (livePending) {
                    result.skipped++;
                    continue;
                }
                if (booking.status === "ASSIGNED" &&
                    activeHandover(reassignment) &&
                    (!booking.scheduledAt || booking.scheduledAt <= now)) {
                    await this.failHandover(String(booking._id), "Original scheduled time has passed", round);
                    result.reassignmentFailed++;
                    continue;
                }
                const isAutoReassignment = booking.status === "ASSIGNED" &&
                    reassignment?.status === "PENDING_REPLACEMENT" &&
                    reassignment?.mode === "AUTO";
                // USER REASSIGNMENT -> AUTOMATIC FALLBACK Manual phase: user can send up to 3 requests in parallel. Fallback starts only when: - all 3 manual slots have been used and none accepted, OR - the user-selection window has expired. Automatic fallback requests are then sent one at a time.
                if (isAutoReassignment) {
                    const currentRound = booking.assignment.currentRound ?? 1;
                    const currentRoundRequests = (booking.assignment.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === currentRound);
                    const manualRequests = currentRoundRequests.filter((request) => request.assignmentType === "MANUAL");
                    const autoRequests = currentRoundRequests.filter((request) => request.assignmentType === "AUTO");
                    const selectionExpiresAt = new Date(Math.min(+new Date(reassignment.requestedAt) + bookingPolicy.selectionMs, +(booking.scheduledAt ?? now)));
                    const selectionExpired = selectionExpiresAt <= now;
                    const manualRequestLimit = this.getReassignmentManualRequestLimit(reassignment.requestedByRole);
                    // USER should still be allowed to send more manual requests. Do not start fallback early unless all 3 manual request slots have already been used.
                    if (["USER", "COORDINATOR"].includes(reassignment.requestedByRole) &&
                        manualRequests.length < manualRequestLimit &&
                        !selectionExpired) {
                        result.waitingForUserSelection += 1;
                        continue;
                    }
                    // Automatic fallback is also capped. If every fallback coordinator rejected/expired, original coordinator remains responsible and reassignment fails safely.
                    if (autoRequests.length >= MAX_REASSIGNMENT_AUTO_ATTEMPTS) {
                        await this.failHandover(String(booking._id), "Maximum automatic replacement attempts reached", round);
                        result.reassignmentFailed += 1;
                        continue;
                    }
                    if (!booking.scheduledAt) {
                        await this.failHandover(String(booking._id), "Booking schedule is missing", round);
                        result.reassignmentFailed += 1;
                        continue;
                    }
                    // Exclude: - currently responsible coordinator A - all manually requested coordinators - all earlier automatic fallback coordinators
                    const excludedCoordinatorIds = [];
                    const currentCoordinatorId = booking.assignment.assignedCoordinatorId;
                    if (currentCoordinatorId) {
                        excludedCoordinatorIds.push(new Types.ObjectId(currentCoordinatorId.toString()));
                    }
                    for (const request of currentRoundRequests) {
                        const id = new Types.ObjectId(request.coordinatorId.toString());
                        if (!excludedCoordinatorIds.some((excludedId) => excludedId.toString() === id.toString())) {
                            excludedCoordinatorIds.push(id);
                        }
                    }
                    const coordinator = await this.findNextAvailableCoordinator(booking, excludedCoordinatorIds, booking.scheduledAt);
                    result.processed += 1;
                    // No coordinator qualifies RIGHT NOW. Keep current coordinator A responsible and retry on next cron.
                    if (!coordinator) {
                        result.noCoordinatorAvailable += 1;
                        if (booking.scheduledAt <= now) {
                            await this.failHandover(String(booking._id), "No replacement coordinator available before the scheduled time", round);
                            result.reassignmentFailed += 1;
                        }
                        continue;
                    }
                    await this.assignReplacementCoordinatorRequest({
                        booking,
                        coordinatorId: coordinator._id,
                        requestedBy: reassignment.requestedBy,
                        assignmentType: "AUTO",
                    });
                    result.reassignmentRequests += 1;
                    continue;
                }
                // NORMAL / RESCHEDULE AUTO ASSIGNMENT
                const currentRound = booking.assignment.currentRound ?? 1;
                const pendingReschedule = booking.assignment.pendingReschedule;
                const targetScheduledAt = pendingReschedule?.requestedScheduledAt ?? booking.scheduledAt;
                if (!targetScheduledAt) {
                    result.skipped += 1;
                    continue;
                }
                //  expirePastDueBookings() owns the expiration. Auto-assignment must never assign a past booking.
                if (targetScheduledAt <= now ||
                    (pendingReschedule && booking.scheduledAt && booking.scheduledAt <= now)) {
                    if (pendingReschedule)
                        await this.failHandover(String(booking._id), "Reschedule selection window ended", round);
                    result.skipped += 1;
                    continue;
                }
                const currentRoundRequests = (booking.assignment.requests ?? []).filter((request) => (request.assignmentRound ?? 1) === currentRound);
                // RESCHEDULE manual-selection phase. Let the user send up to 3 manual requests in parallel before automatic fallback starts. If they send fewer, fallback starts after the same selection window.
                if (pendingReschedule && pendingReschedule.assignmentRound === currentRound) {
                    const manualRequests = currentRoundRequests.filter((request) => request.assignmentType === "MANUAL");
                    const selectionExpiresAt = new Date(Math.min(pendingReschedule.requestedAt.getTime() + bookingPolicy.selectionMs, +targetScheduledAt, +(booking.scheduledAt ?? targetScheduledAt)));
                    const autoRequests = currentRoundRequests.filter((r) => r.assignmentType === "AUTO");
                    if (autoRequests.length >= MAX_REASSIGNMENT_AUTO_ATTEMPTS) {
                        await this.failHandover(String(booking._id), "Maximum reschedule replacement attempts reached", round);
                        result.reassignmentFailed++;
                        continue;
                    }
                    const selectionExpired = selectionExpiresAt <= now;
                    if (manualRequests.length < MAX_RESCHEDULE_USER_REQUESTS && !selectionExpired) {
                        result.waitingForUserSelection += 1;
                        continue;
                    }
                }
                const excludedCoordinatorIds = currentRoundRequests.map((request) => new Types.ObjectId(request.coordinatorId.toString()));
                if (booking.assignment.assignedCoordinatorId)
                    excludedCoordinatorIds.push(booking.assignment.assignedCoordinatorId);
                const coordinator = await this.findNextAvailableCoordinator(booking, excludedCoordinatorIds, targetScheduledAt);
                result.processed += 1;
                if (!coordinator) {
                    result.noCoordinatorAvailable += 1;
                    continue;
                }
                await this.assignCoordinatorRequest({
                    booking,
                    coordinatorId: coordinator._id,
                    assignmentType: "AUTO",
                    scheduledAt: targetScheduledAt,
                });
                result.assigned += 1;
            }
            catch (error) {
                result.failed++;
                console.error(`[AUTO ASSIGN] Booking ${booking._id} failed:`, error);
            }
        }
        return result;
    }
    static async expirePastDueBookings() {
        const now = new Date();
        const bookings = await Booking.find({
            isDeleted: false,
            "payment.status": "PAID",
            // Only paid bookings that never obtained a successful coordinator
            status: { $in: ["CONFIRMED", "ASSIGNMENT_PENDING"] },
            scheduledAt: { $lte: now },
        })
            .sort({ scheduledAt: 1 })
            .limit(100)
            .select("_id");
        const result = {
            processed: 0,
            expiredBookings: 0,
            expiredRequests: 0,
            refundedBookings: 0,
            refundedAmount: 0,
            failed: 0,
        };
        for (const candidate of bookings) {
            const session = await mongoose.startSession();
            try {
                let expiredRequests = 0;
                let refundedAmount = 0;
                let didExpire = false;
                await session.withTransaction(async () => {
                    expiredRequests = 0;
                    refundedAmount = 0;
                    didExpire = false;
                    // Reload inside transaction. This is important because the booking may have changed between the initial query and this transaction.
                    const booking = await Booking.findOne({
                        _id: candidate._id,
                        isDeleted: false,
                        "payment.status": "PAID",
                        status: { $in: ["CONFIRMED", "ASSIGNMENT_PENDING"] },
                    }).session(session);
                    if (!booking || !booking.assignment) {
                        return;
                    }
                    const currentNow = new Date();
                    const currentRound = booking.assignment.currentRound ?? 1;
                    const pendingReschedule = booking.assignment.pendingReschedule;
                    const targetScheduledAt = booking.scheduledAt;
                    if (!targetScheduledAt) {
                        return;
                    }
                    // Another cron/request may have changed the schedule. Never expire a future booking.
                    if (targetScheduledAt > currentNow) {
                        return;
                    }
                    // Extra defensive protection: this flow is only for bookings that NEVER successfully obtained a coordinator.
                    if (booking.assignment.assignedCoordinatorId) {
                        return;
                    }
                    // Expire outstanding coordinator requests.
                    for (const request of booking.assignment.requests ?? []) {
                        if (request.status === "PENDING") {
                            request.status = "EXPIRED";
                            request.respondedAt = currentNow;
                            expiredRequests += 1;
                        }
                    }
                    if (!booking.userId) {
                        throw new Error("Booking user not found for automatic refund");
                    }
                    const alreadyRefunded = booking.payment.refundAmount ?? 0;
                    const refundableAmount = remainingRefundPaise(booking.payment.amountPaid, alreadyRefunded) / 100;
                    // The refund ID is also used by WalletService for refund idempotency.
                    const refundReference = `AUTO-EXP-${booking._id.toString()}`;
                    if (refundableAmount > 0) {
                        const walletTransaction = await WalletService.creditBookingRefund({
                            userId: booking.userId,
                            bookingId: booking._id,
                            refundId: refundReference,
                            amount: refundableAmount,
                            reason: "Automatic refund: no coordinator was available before the scheduled service time",
                            session,
                        });
                        booking.payment.refundAmount = alreadyRefunded + refundableAmount;
                        booking.payment.refundedAt = currentNow;
                        booking.payment.refunds ??= [];
                        booking.payment.refunds.push({
                            refundId: refundReference,
                            amount: refundableAmount,
                            reason: "Automatic refund: no coordinator was available before the scheduled service time",
                            destination: "WALLET",
                            walletTransactionId: walletTransaction._id,
                            refundedAt: currentNow,
                        });
                        refundedAmount = refundableAmount;
                    }
                    // Full remaining amount has been refunded.
                    booking.payment.status = "REFUNDED";
                    // Booking itself is expired.
                    booking.status = "EXPIRED";
                    this.clearHandover(booking, "Original booking schedule expired");
                    booking.assignment.status = "REJECTED";
                    await ChatConversationService.closeForBooking({
                        bookingId: String(booking._id),
                        session,
                    });
                    await booking.save({ session });
                    await this.bookingNotice(booking, "BOOKING_EXPIRED", "Booking expired because a coordinator was not assigned. Any remaining captured payment was credited to the payer wallet.", session);
                    // Emit the same refund domain event used by the normal refund flow.
                    await OutboxService.createEvent({
                        eventId: `PAYMENT.REFUNDED:${booking._id.toString()}:${refundReference}`,
                        eventType: DOMAIN_EVENTS.PAYMENT_REFUNDED,
                        aggregateType: "BOOKING",
                        aggregateId: booking._id.toString(),
                        payload: {
                            bookingId: booking._id.toString(),
                            bookingReference: booking.bookingReference,
                            userId: booking.userId.toString(),
                            refundId: refundReference,
                            refundedAmount: refundableAmount,
                            totalRefunded: booking.payment.refundAmount ?? 0,
                            remainingAmount: 0,
                            paymentStatus: "REFUNDED",
                            refundDestination: "WALLET",
                            reason: "Automatic refund: no coordinator was available before the scheduled service time",
                        },
                        session,
                    });
                    didExpire = true;
                });
                if (!didExpire) {
                    continue;
                }
                await this.invalidateBookingCache(candidate._id.toString());
                result.processed += 1;
                result.expiredBookings += 1;
                result.expiredRequests += expiredRequests;
                if (refundedAmount > 0) {
                    result.refundedBookings += 1;
                    result.refundedAmount += refundedAmount;
                }
            }
            catch (error) {
                result.failed += 1;
                console.error(`[PAST DUE BOOKING] Booking ${candidate._id} failed`, error);
            }
            finally {
                await session.endSession();
            }
        }
        return result;
    }
    static async exportBookingsToCsv(bookingIds) {
        if (!Array.isArray(bookingIds) || bookingIds.length === 0) {
            throw new HttpError(400, "At least one booking ID is required");
        }
        const uniqueBookingIds = [...new Set(bookingIds.map((bookingId) => bookingId.trim()))];
        // Defensive service-level validation. Route already validates these, but the service should remain safe if used elsewhere.
        for (const bookingId of uniqueBookingIds) {
            if (!Types.ObjectId.isValid(bookingId)) {
                throw new HttpError(400, `Invalid booking ID: ${bookingId}`);
            }
        }
        const bookings = await Booking.find({
            _id: { $in: uniqueBookingIds.map((bookingId) => new Types.ObjectId(bookingId)) },
            isDeleted: false,
        })
            .select([
            "_id",
            "bookingReference",
            "bookedBy",
            "bookingFor",
            "customerDetails",
            "entries",
            "pricing",
            "payment",
            "status",
            "assignment.status",
            "assignment.assignedCoordinatorId",
            "assignment.assignmentType",
            "assignment.assignedAt",
            "scheduledAt",
            "completedAt",
            "cancellation",
            "notes",
            "createdAt",
            "updatedAt",
        ].join(" "))
            .populate({
            path: "assignment.assignedCoordinatorId",
            select: "fullName email phoneNumber userReference",
        })
            .lean();
        if (bookings.length === 0) {
            throw new HttpError(404, "No bookings found for export");
        }
        const formatDate = (value) => {
            if (!value) {
                return "";
            }
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) {
                return "";
            }
            return date.toISOString();
        };
        // One Booking can contain either SERVICE or PACKAGE entries. We convert snapshots into readable names instead of exporting ObjectIds.
        const getEntryDetails = (entries) => {
            const entryTypes = [];
            const itemNames = [];
            const tiers = [];
            const locations = [];
            for (const entry of entries ?? []) {
                if (entry.entryType === "SERVICE" && entry.serviceConfiguration) {
                    const configuration = entry.serviceConfiguration;
                    entryTypes.push("SERVICE");
                    if (configuration.serviceSnapshot?.name) {
                        itemNames.push(configuration.serviceSnapshot.name);
                    }
                    if (configuration.tier?.name) {
                        tiers.push(configuration.tier.name);
                    }
                    if (configuration.location?.name) {
                        locations.push(configuration.location.name);
                    }
                    continue;
                }
                if (entry.entryType === "PACKAGE" && entry.packageConfiguration) {
                    const configuration = entry.packageConfiguration;
                    entryTypes.push("PACKAGE");
                    if (configuration.packageSnapshot?.name) {
                        itemNames.push(configuration.packageSnapshot.name);
                    }
                    // Package can contain many selected/addon services.
                    const packageServices = [
                        ...(configuration.selectedServices ?? []),
                        ...(configuration.addonServices ?? []),
                    ];
                    for (const service of packageServices) {
                        if (service.tier?.name) {
                            tiers.push(service.tier.name);
                        }
                        if (service.location?.name) {
                            locations.push(service.location.name);
                        }
                    }
                }
            }
            return {
                entryTypes: [...new Set(entryTypes)].join(" | "),
                itemNames: [...new Set(itemNames)].join(" | "),
                tiers: [...new Set(tiers)].join(" | "),
                locations: [...new Set(locations)].join(" | "),
            };
        };
        const headers = [
            "Booking ID",
            "Booking Reference",
            "Booking Status",
            "Booked By",
            "Booking For",
            "Customer Name",
            "Customer Email",
            "Customer Phone",
            "Customer Address",
            "Caste",
            "Gotra",
            "Entry Type",
            "Service / Package",
            "Tier",
            "Location",
            "Base Amount",
            "Addon Amount",
            "Subtotal",
            "Coupon Code",
            "Discount Amount",
            "Commission Percentage",
            "Commission Base Amount",
            "Admin Commission Amount",
            "Coordinator Payable Amount",
            "Taxable Amount",
            "CGST Amount",
            "SGST Amount",
            "IGST Amount",
            "Total Tax",
            "Grand Total",
            "Payment Status",
            "Payment Method",
            "Payment Gateway",
            "Amount Paid",
            "Currency",
            "Provider Order ID",
            "Provider Payment ID",
            "Paid At",
            "Refund Amount",
            "Refunded At",
            "Assignment Status",
            "Coordinator Name",
            "Coordinator Reference",
            "Assignment Type",
            "Assigned At",
            "Scheduled At",
            "Completed At",
            "Cancellation Reason",
            "Cancelled By Role",
            "Cancelled At",
            "Cancellation Refund Amount",
            "Notes",
            "Created At",
            "Updated At",
        ];
        const rows = bookings.map((booking) => {
            const entryDetails = getEntryDetails(booking.entries ?? []);
            const coordinator = booking.assignment?.assignedCoordinatorId &&
                typeof booking.assignment.assignedCoordinatorId === "object"
                ? booking.assignment.assignedCoordinatorId
                : null;
            const taxSummary = booking.pricing?.taxSummary ?? {};
            return [
                booking._id,
                booking.bookingReference,
                booking.status,
                booking.bookedBy,
                booking.bookingFor,
                booking.customerDetails?.name,
                booking.customerDetails?.email,
                booking.customerDetails?.phone,
                booking.customerDetails?.address,
                booking.customerDetails?.caste,
                booking.customerDetails?.gotra,
                entryDetails.entryTypes,
                entryDetails.itemNames,
                entryDetails.tiers,
                entryDetails.locations,
                booking.pricing?.baseAmount,
                booking.pricing?.addonAmount,
                booking.pricing?.subtotal,
                booking.pricing?.couponCode,
                booking.pricing?.discountAmount,
                booking.pricing?.commissionPercentage,
                booking.pricing?.commissionBaseAmount,
                booking.pricing?.commissionAmount,
                booking.pricing?.coordinatorPayableAmount,
                taxSummary.taxableAmount,
                taxSummary.cgstAmount,
                taxSummary.sgstAmount,
                taxSummary.igstAmount,
                taxSummary.totalTax,
                booking.pricing?.grandTotal,
                booking.payment?.status,
                booking.payment?.paymentMethod,
                booking.payment?.gateway,
                booking.payment?.amountPaid,
                booking.payment?.currency,
                booking.payment?.providerOrderId,
                booking.payment?.providerPaymentId,
                formatDate(booking.payment?.paidAt),
                booking.payment?.refundAmount,
                formatDate(booking.payment?.refundedAt),
                booking.assignment?.status,
                coordinator?.fullName,
                coordinator?.userReference,
                booking.assignment?.assignmentType,
                formatDate(booking.assignment?.assignedAt),
                formatDate(booking.scheduledAt),
                formatDate(booking.completedAt),
                booking.cancellation?.reason,
                booking.cancellation?.cancelledByRole,
                formatDate(booking.cancellation?.cancelledAt),
                booking.cancellation?.refundAmount,
                booking.notes,
                formatDate(booking.createdAt),
                formatDate(booking.updatedAt),
            ];
        });
        const csv = [
            headers.map(escapeCsv).join(","),
            ...rows.map((row) => row.map(escapeCsv).join(",")),
        ].join("\n");
        return { csv, total: bookings.length };
    }
    static async exportBookingPaymentsToCsv(bookingIds) {
        if (!Array.isArray(bookingIds) || bookingIds.length === 0 || bookingIds.length > 1000) {
            throw new HttpError(400, "Between 1 and 1000 booking IDs are required");
        }
        if (bookingIds.some((id) => typeof id !== "string" || !/^[a-fA-F0-9]{24}$/.test(id))) {
            throw new HttpError(400, "Invalid booking ID");
        }
        const uniqueBookingIds = [...new Set(bookingIds.map((id) => id.toLowerCase()))];
        const bookings = await Booking.find({
            _id: {
                $in: uniqueBookingIds.map((id) => new Types.ObjectId(id)),
            },
            isDeleted: false,
        })
            .select([
            "_id",
            "bookingReference",
            "userId",
            "assignment.assignedCoordinatorId",
            "pricing.grandTotal",
            "payment.status",
            "payment.amountPaid",
            "payment.refundAmount",
            "payment.paidAt",
        ].join(" "))
            .populate({
            path: "userId",
            select: "fullName",
        })
            .populate({
            path: "assignment.assignedCoordinatorId",
            select: "fullName",
        })
            .lean();
        if (bookings.length !== uniqueBookingIds.length) {
            throw new HttpError(404, "One or more bookings are unavailable for export");
        }
        const bookingMap = new Map(bookings.map((booking) => [booking._id.toString(), booking]));
        const headers = [
            "booking",
            "customer",
            "coordinator",
            "status",
            "bookedTotal",
            "paid",
            "refunded",
            "netReceived",
            "paidAt",
        ];
        const numericValue = (value) => {
            return typeof value === "number" && Number.isFinite(value) ? value : null;
        };
        const rows = uniqueBookingIds.map((id) => {
            const booking = bookingMap.get(id);
            const paid = numericValue(booking.payment?.amountPaid);
            const refunded = numericValue(booking.payment?.refundAmount);
            const netReceived = paid !== null && refunded !== null ? Math.round((paid - refunded) * 100) / 100 : null;
            const paidAt = booking.payment?.paidAt;
            const values = [
                booking.bookingReference,
                booking.userId?.fullName,
                booking.assignment?.assignedCoordinatorId?.fullName,
                booking.payment?.status,
                numericValue(booking.pricing?.grandTotal),
                paid,
                refunded,
                netReceived,
                paidAt,
            ];
            return values.map(escapeCsv).join(",");
        });
        const csv = [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
        return {
            csv,
            total: bookings.length,
        };
    }
}
//# sourceMappingURL=booking.service.js.map