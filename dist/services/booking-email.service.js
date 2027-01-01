import { createHash } from "node:crypto";
import { Booking } from "../models/booking.model.js";
import { User } from "../models/user.model.js";
import { persistExternalEmail } from "../services/external-notification-delivery.service.js";
import { EmailService } from "../utils/sendEmail.js";
import { beneficiaryContent, isCurrentBeneficiaryEvent, } from "../utils/bookingEmail.js";
function beneficiaryJobId(bookingId, eventId, event) {
    return ("beneficiary-" +
        createHash("sha256")
            .update(eventId + "|" + bookingId + "|" + event)
            .digest("hex"));
}
// Older queued reminders have no explicit window; their stable job ID encodes it.
function legacyReminderHours(bookingId, expectedTime, jobId) {
    if (!Number.isFinite(expectedTime) || !jobId)
        return undefined;
    for (const hours of [2, 24])
        if (beneficiaryJobId(bookingId, `BOOKING:${bookingId}:${hours}_HOUR_REMINDER:${expectedTime}`, "reminder") === jobId)
            return hours;
    return undefined;
}
const enabled = () => process.env.BOOKING_BENEFICIARY_EMAIL_ENABLED === "true";
export class BookingEmailService {
    // External beneficiary delivery is opt-in at deployment level. Never send payment data or access tokens.
    static async queueBeneficiary(bookingId, eventId, event, scheduledAt, reminderHours) {
        if (!enabled() || (event === "reminder" && (!scheduledAt || !reminderHours)))
            return;
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false, bookingFor: "OTHER" })
            .select("customerDetails.email userId")
            .lean();
        const to = booking?.customerDetails?.email?.trim().toLowerCase();
        if (!to || !booking?.userId)
            return;
        const purchaser = await User.findById(booking.userId).select("email").lean();
        if (to === purchaser?.email?.trim().toLowerCase())
            return;
        // Bind the queued job to the recipient at enqueue time without putting their email address in Redis.
        const recipientHash = createHash("sha256").update(to).digest("hex");
        const jobId = beneficiaryJobId(bookingId, eventId, event);
        await persistExternalEmail(jobId, bookingId, {
            kind: "booking-beneficiary",
            bookingId,
            event,
            recipientHash,
            ...(scheduledAt && { expectedTime: scheduledAt.getTime() }),
            ...(event === "reminder" && reminderHours && { reminderHours }),
        });
    }
    static async deliverBeneficiary(data, jobId) {
        if (!enabled())
            return { skipped: true };
        const booking = await Booking.findOne({
            _id: data.bookingId,
            isDeleted: false,
            bookingFor: "OTHER",
        })
            .select("customerDetails.email userId bookingReference scheduledAt status payment.status")
            .lean();
        const to = booking?.customerDetails?.email?.trim().toLowerCase();
        if (!booking ||
            !to ||
            !booking.userId ||
            createHash("sha256").update(to).digest("hex") !== data.recipientHash ||
            (data.event === "reminder" && booking.payment?.status !== "PAID") ||
            !isCurrentBeneficiaryEvent(data.event, booking.status, booking.scheduledAt, data.expectedTime, Date.now(), data.reminderHours ?? legacyReminderHours(data.bookingId, data.expectedTime, jobId)))
            return { skipped: true };
        const purchaser = await User.findById(booking.userId).select("email").lean();
        if (to === purchaser?.email?.trim().toLowerCase())
            return { skipped: true };
        const content = beneficiaryContent(data.event, booking.bookingReference, booking.scheduledAt);
        const result = await EmailService.sendExternalEmail(to, content.title, content);
        return { messageId: result.messageId };
    }
}
//# sourceMappingURL=booking-email.service.js.map