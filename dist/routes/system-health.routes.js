import { FamilyResearchPaymentService } from "../services/family-research-payment.service.js";
import { Types } from "mongoose";
import { BookingService } from "../services/booking.service.js";
import { BookingResolution } from "../models/booking-resolution.model.js";
import { recordGatewayRefund } from "../services/payment-incident-resolution.service.js";
import { HttpError } from "../utils/httpError.js";
import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { Role } from "../types/rbac.js";
import { getBackgroundHealth } from "../background/health.service.js";
import { BookingPaymentIncident } from "../models/booking-payment-incident.model.js";
import { Booking } from "../models/booking.model.js";
const router = Router();
router.get("/booking-review", authenticate, authorizeRoles(Role.ADMIN), requirePermission("booking.read"), async (req, res, next) => {
    try {
        const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 20);
        if (!Number.isSafeInteger(page) ||
            page < 1 ||
            page > 10000 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100)
            return void res.status(400).json({ success: false, message: "Invalid pagination" });
        const filter = {
            isDeleted: false,
            "lifecycleReview.flaggedAt": { $exists: true },
            status: {
                $in: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
            },
        };
        const [items, total] = await Promise.all([
            Booking.find(filter)
                .select("bookingReference status scheduledAt lifecycleReview assignment.assignedCoordinatorId coordinatorSettlement payment.status payment.amountPaid payment.refundAmount pricing.coordinatorPayableAmount execution.startedAt execution.serviceExecutions.status")
                .sort({ "lifecycleReview.flaggedAt": -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Booking.countDocuments(filter),
        ]);
        res
            .set("Cache-Control", "no-store")
            .json({ success: true, data: { items, total, page, limit } });
    }
    catch (error) {
        next(error);
    }
});
router.get("/background-jobs", authenticate, authorizeRoles(Role.ADMIN), requirePermission("booking.read"), async (_req, res, next) => {
    try {
        res
            .set("Cache-Control", "no-store")
            .json({ success: true, data: await getBackgroundHealth() });
    }
    catch (error) {
        next(error);
    }
});
router.get("/payment-reconciliation/incidents", authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.refund_read"), async (req, res, next) => {
    try {
        const rawPage = Number(req.query.page ?? 1);
        const rawLimit = Number(req.query.limit ?? 20);
        if (!Number.isSafeInteger(rawPage) ||
            rawPage < 1 ||
            rawPage > 10000 ||
            !Number.isSafeInteger(rawLimit) ||
            rawLimit < 1 ||
            rawLimit > 100)
            return void res.status(400).json({ success: false, message: "Invalid pagination" });
        const [items, total] = await Promise.all([
            BookingPaymentIncident.find({
                status: req.query.status === "RESOLVED" ? "RESOLVED" : "OPEN",
            })
                .sort({ firstSeenAt: -1, _id: -1 })
                .skip((rawPage - 1) * rawLimit)
                .limit(rawLimit)
                .lean(),
            BookingPaymentIncident.countDocuments({
                status: req.query.status === "RESOLVED" ? "RESOLVED" : "OPEN",
            }),
        ]);
        res
            .set("Cache-Control", "no-store")
            .json({ success: true, data: { items, total, page: rawPage, limit: rawLimit } });
    }
    catch (error) {
        next(error);
    }
});
const validateReason = (value) => {
    if (typeof value !== "string" || value.trim().length < 3 || value.length > 500)
        throw new HttpError(400, "Reason must be 3–500 characters");
    return value.trim();
};
router.post("/payment-reconciliation/incidents/:id/booking/resolve", authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.refund_read"), requirePermission("booking.refund"), async (req, res, next) => {
    try {
        const id = req.params.id;
        const actor = req.user?.userId;
        const reason = validateReason(req.body?.reason);
        if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) || !actor)
            throw new HttpError(400, "Invalid incident or actor");
        const action = req.body?.action;
        if (!["APPLY_PAYMENT", "RECORD_GATEWAY_REFUND"].includes(action))
            throw new HttpError(400, "Invalid incident action");
        const data = action === "APPLY_PAYMENT"
            ? await BookingService.applyPaymentIncident(id, actor, reason)
            : await recordGatewayRefund(id, actor, reason, "booking");
        res.json({ success: true, data });
    }
    catch (error) {
        next(error);
    }
});
router.post("/payment-reconciliation/incidents/:id/research/resolve", authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.refund_read"), requirePermission("family_research.refund"), async (req, res, next) => {
    try {
        const id = req.params.id;
        const actor = req.user?.userId;
        const reason = validateReason(req.body?.reason);
        if (typeof id !== "string" ||
            !/^[a-f0-9]{64}$/.test(id) ||
            !actor ||
            !["APPLY_PAYMENT", "RECORD_GATEWAY_REFUND"].includes(req.body?.action))
            throw new HttpError(400, "Invalid research resolution");
        res.json({
            success: true,
            data: req.body.action === "APPLY_PAYMENT"
                ? await FamilyResearchPaymentService.applyPaymentIncident(id, actor, reason)
                : await recordGatewayRefund(id, actor, reason, "research"),
        });
    }
    catch (error) {
        next(error);
    }
});
router.get("/booking-review/:bookingId/history", authenticate, authorizeRoles(Role.ADMIN), requirePermission("booking.read"), async (req, res, next) => {
    try {
        const id = req.params.bookingId;
        if (typeof id !== "string" || !Types.ObjectId.isValid(id))
            throw new HttpError(400, "Invalid booking ID");
        const items = await BookingResolution.find({ bookingId: new Types.ObjectId(id) })
            .sort({ createdAt: -1 })
            .limit(100)
            .select("-fingerprint")
            .lean();
        res.set("Cache-Control", "no-store").json({ success: true, data: items });
    }
    catch (error) {
        next(error);
    }
});
for (const finance of [false, true]) {
    router.post("/booking-review/:bookingId/" + (finance ? "finance" : "resolve"), authenticate, authorizeRoles(Role.ADMIN), requirePermission(finance ? "booking.refund" : "booking.status"), requirePermission(finance ? "finance.refund_read" : "booking.read"), async (req, res, next) => {
        try {
            const bookingId = req.params.bookingId;
            const actorId = req.user?.userId;
            const { action, expectedFlaggedAt, scheduledAt, amount } = req.body ?? {};
            const allowed = finance
                ? ["APPROVE_SETTLEMENT", "REVERSE_SETTLEMENT", "APPROVE_REFUND"]
                : ["OPEN_DISPUTE", "RESCHEDULE", "TERMINATE", "RESUME_EXECUTION", "CLOSE_REVIEW"];
            if (typeof bookingId !== "string" ||
                !actorId ||
                !allowed.includes(action) ||
                (expectedFlaggedAt !== undefined && typeof expectedFlaggedAt !== "string") ||
                (scheduledAt !== undefined && typeof scheduledAt !== "string") ||
                (amount !== undefined && typeof amount !== "number"))
                throw new HttpError(400, "Invalid resolution input");
            const data = await BookingService.resolveBookingReview({
                bookingId,
                actorId,
                action,
                reason: validateReason(req.body?.reason),
                idempotencyKey: req.header("Idempotency-Key") ?? "",
                expectedFlaggedAt,
                scheduledAt,
                amount,
            });
            res.status(data?.status === "PENDING_FUNDS" ? 202 : 200).json({ success: true, data });
        }
        catch (error) {
            next(error);
        }
    });
}
export default router;
//# sourceMappingURL=system-health.routes.js.map