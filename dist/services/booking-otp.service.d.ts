export declare function bookingOtpCode(bookingId: string, requestId: string): string;
export declare const otpRecipientHash: (email: string) => string;
export declare class BookingOtpService {
    static deliver(bookingId: string, requestId: string): Promise<{
        messageId: string;
        accepted: (string | import("nodemailer/lib/mailer/index.js").Address)[];
        rejected: (string | import("nodemailer/lib/mailer/index.js").Address)[];
    } | {
        skipped: boolean;
    }>;
}
//# sourceMappingURL=booking-otp.service.d.ts.map