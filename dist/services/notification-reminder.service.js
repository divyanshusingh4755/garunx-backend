import { BookingEmailService } from "./booking-email.service.js";
import { Booking } from "../models/booking.model.js";
import { NotificationService } from "./notification.service.js";
import { formatBookingDate, bookingReminderHours, BOOKING_REMINDER_MAX_MS, PAYMENT_EXPIRY_REMINDER_MS, } from "../utils/bookingEmail.js";
import { Role } from "../types/rbac.js";
export class NotificationReminderService {
    static async processUpcomingBookingReminders() {
        const now = new Date();
        const windowEnd = new Date(now.getTime() + BOOKING_REMINDER_MAX_MS);
        const bookings = await Booking.find({
            isDeleted: false,
            status: { $in: ["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"] },
            "payment.status": "PAID",
            scheduledAt: { $gt: now, $lte: windowEnd },
            userId: { $exists: true, $ne: null },
        }).select("_id userId bookingReference scheduledAt assignment.assignedCoordinatorId");
        let processed = 0;
        let failed = 0;
        for (const booking of bookings) {
            if (!booking.userId || !booking.scheduledAt) {
                continue;
            }
            try {
                const hours = bookingReminderHours(booking.scheduledAt);
                if (!hours)
                    continue;
                const suffix = `${hours}_HOUR_REMINDER`;
                // One unavailable template or recipient must not prevent the other
                // recipients from getting this time-sensitive reminder.
                const jobs = [
                    NotificationService.createFromTemplate({
                        recipientId: booking.userId,
                        recipientRole: Role.USER,
                        templateCode: `BOOKING_${suffix}`,
                        variables: {
                            bookingReference: booking.bookingReference,
                            scheduledAt: formatBookingDate(booking.scheduledAt),
                        },
                        referenceId: booking._id,
                        dedupeKey: `BOOKING:${booking._id}:${suffix}:${booking.scheduledAt.getTime()}`,
                        channels: { email: true, push: true },
                    }),
                ];
                const coordinatorId = booking.assignment?.assignedCoordinatorId;
                if (coordinatorId) {
                    jobs.push(NotificationService.createFromTemplate({
                        recipientId: coordinatorId,
                        recipientRole: Role.COORDINATOR,
                        templateCode: `COORDINATOR_BOOKING_${suffix}`,
                        variables: {
                            bookingReference: booking.bookingReference,
                            scheduledAt: formatBookingDate(booking.scheduledAt),
                        },
                        referenceId: booking._id,
                        dedupeKey: `BOOKING:${booking._id}:COORDINATOR_${suffix}:${coordinatorId}:${booking.scheduledAt.getTime()}`,
                        channels: { email: true, push: true },
                    }));
                }
                const results = await Promise.allSettled([
                    ...jobs,
                    BookingEmailService.queueBeneficiary(booking._id.toString(), `BOOKING:${booking._id}:${suffix}:${booking.scheduledAt.getTime()}`, "reminder", booking.scheduledAt, hours),
                ]);
                for (const result of results)
                    if (result.status === "fulfilled" && result.value?.created)
                        processed++;
                if (results.some((result) => result.status === "rejected"))
                    throw new Error("One or more reminder recipients could not be queued");
            }
            catch {
                failed++;
                console.error("[BOOKING REMINDER] A booking reminder could not be queued");
            }
        }
        return { processed, failed };
    }
    static async processPaymentExpiryReminders() {
        const now = new Date();
        const windowStart = new Date(now.getTime());
        const windowEnd = new Date(now.getTime() + PAYMENT_EXPIRY_REMINDER_MS);
        const bookings = await Booking.find({
            isDeleted: false,
            status: "PENDING_PAYMENT",
            "payment.status": "PENDING",
            paymentExpiresAt: {
                $gt: windowStart,
                $lte: windowEnd,
            },
            userId: { $exists: true, $ne: null },
        }).select("_id userId bookingReference paymentExpiresAt");
        let processed = 0;
        let failed = 0;
        for (const booking of bookings) {
            if (!booking.userId || !booking.paymentExpiresAt) {
                continue;
            }
            try {
                const result = await NotificationService.createFromTemplate({
                    recipientId: booking.userId,
                    recipientRole: Role.USER,
                    templateCode: "PAYMENT_EXPIRY_REMINDER",
                    variables: {
                        bookingReference: booking.bookingReference,
                        paymentExpiresAt: formatBookingDate(booking.paymentExpiresAt),
                    },
                    referenceId: booking._id,
                    dedupeKey: `BOOKING:${booking._id}:PAYMENT_EXPIRY_30_MIN:${booking.paymentExpiresAt.getTime()}`,
                    channels: { email: true, push: true },
                });
                if (result.created) {
                    processed++;
                }
            }
            catch {
                failed++;
                console.error("[PAYMENT REMINDER] A payment reminder could not be queued");
            }
        }
        return { processed, failed };
    }
}
//# sourceMappingURL=notification-reminder.service.js.map