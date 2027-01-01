import { Booking } from "../models/booking.model.js";
import { Role } from "../types/rbac.js";
import { isCurrentReminder } from "../utils/bookingEmail.js";
/** Checks volatile booking messages again immediately before provider delivery. */
export async function isCurrentBookingNotification(notification) {
    const code = notification.templateCode ?? "";
    if (code === "HOMEPAGE_ENQUIRY_CREATED") {
        const { notificationAdminHasPermission } = await import("../services/notification-admin-recipient.service.js");
        const { HomepageEnquiry } = await import("../models/homepage.model.js");
        return (notification.recipientRole === Role.ADMIN &&
            !!(await HomepageEnquiry.exists({ _id: notification.referenceId, status: "PENDING" })) &&
            notificationAdminHasPermission(String(notification.recipientId), "user_query.read"));
    }
    if (code === "BOOKING_REVIEW_REQUIRED") {
        const { notificationAdminHasPermission } = await import("../services/notification-admin-recipient.service.js");
        return (notification.recipientRole === Role.ADMIN &&
            !!(await Booking.exists({
                _id: notification.referenceId,
                isDeleted: false,
                "lifecycleReview.flaggedAt": { $exists: true },
            })) &&
            notificationAdminHasPermission(String(notification.recipientId), "booking.read"));
    }
    if (![
        "BOOKING_LIFECYCLE",
        "BOOKING_CONFIRMED",
        "PAYMENT_FAILED",
        "BOOKING_STARTED",
        "BOOKING_COMPLETED",
        "BOOKING_CANCELLED",
        "COORDINATOR_BOOKING_CANCELLED",
        "PAYMENT_REFUNDED",
        "BOOKING_ASSIGNMENT_REQUESTED",
        "BOOKING_ASSIGNED",
        "COORDINATOR_BOOKING_ASSIGNED",
        "BOOKING_RESCHEDULED",
        "COORDINATOR_BOOKING_RESCHEDULED",
        "BOOKING_24_HOUR_REMINDER",
        "COORDINATOR_BOOKING_24_HOUR_REMINDER",
        "BOOKING_2_HOUR_REMINDER",
        "COORDINATOR_BOOKING_2_HOUR_REMINDER",
        "PAYMENT_EXPIRY_REMINDER",
    ].includes(code))
        return true;
    const booking = await Booking.findOne({ _id: notification.referenceId, isDeleted: false })
        .select("userId status payment.status scheduledAt paymentExpiresAt assignment lifecycleReview")
        .lean();
    if (!booking)
        return false;
    const recipient = String(notification.recipientId);
    const match = notification.dedupeKey?.match(/OUTBOX-BOOKING\.(?:ASSIGNMENT_REQUESTED|ASSIGNED|RESCHEDULED):[a-f0-9]{24}:(\d+)(?=[:-])/i);
    const round = match ? Number(match[1]) : undefined;
    if (code === "BOOKING_LIFECYCLE") {
        const key = notification.dedupeKey ?? "";
        const lifecycle = key.match(/OUTBOX-BOOKING\.LIFECYCLE:[a-f0-9]{24}:(\d+):(.+)-(USER|COORDINATOR)-[a-f0-9]{24}$/i);
        const released = key.includes(":RELEASED-COORDINATOR-");
        if (released)
            return (notification.recipientRole === Role.COORDINATOR &&
                String(booking.assignment?.assignedCoordinatorId) !== recipient);
        if (!lifecycle)
            return false;
        const kind = lifecycle[2];
        const owns = notification.recipientRole === Role.USER && String(booking.userId) === recipient;
        const coordinator = notification.recipientRole === Role.COORDINATOR &&
            String(booking.assignment?.assignedCoordinatorId) === recipient;
        const request = kind.match(/^REQUEST_(REJECTED|EXPIRED|UNAVAILABLE):([a-f0-9]{24})$/i);
        if (kind === "BOOKING_EXPIRED")
            return owns && booking.status === "EXPIRED";
        if (kind.startsWith("ACTION_REQUIRED") ||
            kind.startsWith("COORDINATOR_INELIGIBLE") ||
            kind.startsWith("PARTIAL_EXECUTION_SETTLEMENT"))
            return ((owns || coordinator) &&
                !!booking.lifecycleReview?.flaggedAt &&
                ["ASSIGNED", "IN_PROGRESS", "COMPLETED"].includes(booking.status));
        if (!["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"].includes(booking.status) ||
            booking.payment.status !== "PAID")
            return false;
        if (request)
            return (Number(lifecycle[1]) === booking.assignment?.currentRound &&
                ((owns &&
                    (booking.status !== "ASSIGNED" ||
                        !!booking.assignment?.pendingReschedule ||
                        ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED", "FAILED"].includes(booking.assignment?.reassignment?.status ?? ""))) ||
                    (notification.recipientRole === Role.COORDINATOR && request[2] === recipient)) &&
                !!booking.assignment?.requests.some((r) => String(r.coordinatorId) === request[2] &&
                    r.assignmentRound === Number(lifecycle[1]) &&
                    r.status === (request[1] === "UNAVAILABLE" ? "CANCELLED" : request[1])));
        if ((!owns && !coordinator) || Number(lifecycle[1]) !== booking.assignment?.currentRound)
            return false;
        if (kind === "REASSIGNMENT_REQUESTED")
            return ["PENDING_REPLACEMENT", "REPLACEMENT_REQUESTED"].includes(booking.assignment?.reassignment?.status ?? "");
        if (kind === "RESCHEDULE_REQUESTED")
            return !!booking.assignment?.pendingReschedule;
        if (kind === "RESCHEDULE_ABORTED" || kind === "RESCHEDULE_FAILED")
            return !booking.assignment?.pendingReschedule;
        if (kind === "REASSIGNMENT_FAILED")
            return booking.assignment?.reassignment?.status === "FAILED";
        return false;
    }
    if (code === "BOOKING_CONFIRMED")
        return (notification.recipientRole === Role.USER &&
            String(booking.userId) === recipient &&
            booking.payment.status === "PAID" &&
            !["CANCELLED", "EXPIRED"].includes(booking.status));
    if (["BOOKING_STARTED", "BOOKING_COMPLETED", "BOOKING_CANCELLED"].includes(code))
        return (notification.recipientRole === Role.USER &&
            String(booking.userId) === recipient &&
            booking.status ===
                (code === "BOOKING_STARTED"
                    ? "IN_PROGRESS"
                    : code === "BOOKING_COMPLETED"
                        ? "COMPLETED"
                        : "CANCELLED"));
    if (code === "COORDINATOR_BOOKING_CANCELLED")
        return (notification.recipientRole === Role.COORDINATOR &&
            String(booking.assignment?.assignedCoordinatorId) === recipient &&
            booking.status === "CANCELLED");
    if (code === "PAYMENT_REFUNDED")
        return (notification.recipientRole === Role.USER &&
            String(booking.userId) === recipient &&
            ["PARTIAL_REFUND", "REFUNDED"].includes(booking.payment.status));
    if (code === "PAYMENT_FAILED")
        return (notification.recipientRole === Role.USER &&
            String(booking.userId) === recipient &&
            booking.payment.status === "FAILED");
    if (code === "BOOKING_ASSIGNMENT_REQUESTED") {
        return (notification.recipientRole === Role.COORDINATOR &&
            booking.payment.status === "PAID" &&
            ["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"].includes(booking.status) &&
            round === booking.assignment?.currentRound &&
            !!booking.assignment?.requests.some((r) => r.status === "PENDING" &&
                String(r.coordinatorId) === recipient &&
                r.assignmentRound === round &&
                !!r.responseDeadlineAt &&
                +r.responseDeadlineAt > Date.now()));
    }
    const owner = notification.recipientRole === Role.USER
        ? String(booking.userId) === recipient
        : notification.recipientRole === Role.COORDINATOR &&
            String(booking.assignment?.assignedCoordinatorId) === recipient;
    if (!owner)
        return false;
    if (code.endsWith("_REMINDER"))
        return isCurrentReminder(code, booking.status, booking.payment.status, code === "PAYMENT_EXPIRY_REMINDER" ? booking.paymentExpiresAt : booking.scheduledAt, Number(notification.dedupeKey?.split(":").at(-1)));
    if (booking.payment.status !== "PAID" ||
        !["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"].includes(booking.status))
        return false;
    if (code.endsWith("RESCHEDULED")) {
        const time = notification.dedupeKey?.match(/:(\d{13})-(USER|COORDINATOR)-/);
        return !!time && +new Date(booking.scheduledAt ?? 0) === Number(time[1]);
    }
    return (booking.status === "ASSIGNED" &&
        (round === undefined ||
            booking.assignment?.currentRound === round ||
            !!booking.assignment?.requests.some((r) => r.status === "ACCEPTED" &&
                String(r.coordinatorId) === String(booking.assignment?.assignedCoordinatorId) &&
                r.assignmentRound === round)));
}
//# sourceMappingURL=booking-notification-state.service.js.map