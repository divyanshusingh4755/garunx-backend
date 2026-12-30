import { createHash } from "node:crypto";
import { Booking } from "../models/booking.model.js";
import { User } from "../models/user.model.js";
import { notificationEmailQueue } from "../queues/notification-email.queue.js";
import { EmailService } from "../utils/sendEmail.js";
import { beneficiaryContent, isCurrentBeneficiaryEvent, } from "../utils/bookingEmail.js";
const enabled = () => process.env.BOOKING_BENEFICIARY_EMAIL_ENABLED === "true";
export class BookingEmailService {
    // External beneficiary delivery is opt-in at deployment level. Never send payment data or access tokens.
    static async queueBeneficiary(bookingId, eventId, event, scheduledAt) {
        if (!enabled())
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
        const jobId = "beneficiary-" +
            createHash("sha256")
                .update(eventId + "|" + bookingId + "|" + event)
                .digest("hex");
        await notificationEmailQueue.add("booking-beneficiary-email", {
            kind: "booking-beneficiary",
            bookingId,
            event,
            recipientHash,
            ...(scheduledAt && { expectedTime: scheduledAt.getTime() }),
        }, { jobId });
    }
    static async deliverBeneficiary(data) {
        if (!enabled())
            return { skipped: true };
        const booking = await Booking.findOne({
            _id: data.bookingId,
            isDeleted: false,
            bookingFor: "OTHER",
        })
            .select("customerDetails.email userId bookingReference scheduledAt status")
            .lean();
        const to = booking?.customerDetails?.email?.trim().toLowerCase();
        if (!booking ||
            !to ||
            !booking.userId ||
            createHash("sha256").update(to).digest("hex") !== data.recipientHash ||
            !isCurrentBeneficiaryEvent(data.event, booking.status, booking.scheduledAt, data.expectedTime))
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