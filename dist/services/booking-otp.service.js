import { createHash, createHmac } from "node:crypto";
import { Booking } from "../models/booking.model.js";
import { Role } from "../types/rbac.js";
import { User } from "../models/user.model.js";
import { EmailService } from "../utils/sendEmail.js";
export function bookingOtpCode(bookingId, requestId) {
    const secret = process.env.BOOKING_OTP_SECRET;
    if (!secret || secret.length < 32)
        throw new Error("BOOKING_OTP_SECRET must contain at least 32 characters");
    const digest = createHmac("sha256", secret).update("booking-otp-v1:" + bookingId + ":" + requestId).digest();
    return String(digest.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}
export const otpRecipientHash = (email) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
export class BookingOtpService {
    static async deliver(bookingId, requestId) {
        const booking = await Booking.findOne({ _id: bookingId, isDeleted: false,
            status: "IN_PROGRESS", "payment.status": "PAID", "execution.stage": "CUSTOMER_VERIFICATION_PENDING",
            "execution.otpVerification.requestId": requestId, "execution.otpVerification.status": "PENDING",
            "execution.otpVerification.expiresAt": { $gt: new Date() },
        }).select("+execution.otpVerification.recipientHash").lean();
        if (!booking?.userId)
            return { skipped: true };
        const purchaser = await User.findOne({ _id: booking.userId, role: Role.USER, isActive: true, isEmailVerified: true })
            .select("email").lean();
        if (!purchaser?.email || otpRecipientHash(purchaser.email) !== booking.execution?.otpVerification?.recipientHash)
            return { skipped: true };
        const otp = bookingOtpCode(bookingId, requestId);
        return EmailService.sendExternalEmail(purchaser.email, "GarunX – Booking verification code", {
            title: "Booking verification code",
            paragraphs: [`Your booking verification code is ${otp}.`, "Share it with your assigned coordinator only when the ritual service is ready to begin. This code expires in 10 minutes."],
        });
    }
}
//# sourceMappingURL=booking-otp.service.js.map