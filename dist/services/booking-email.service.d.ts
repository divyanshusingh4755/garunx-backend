import { type BeneficiaryEvent, type BookingReminderHours } from "../utils/bookingEmail.js";
export declare class BookingEmailService {
    static queueBeneficiary(bookingId: string, eventId: string, event: BeneficiaryEvent, scheduledAt?: Date, reminderHours?: BookingReminderHours): Promise<void>;
    static deliverBeneficiary(data: {
        bookingId: string;
        event: BeneficiaryEvent;
        recipientHash: string;
        expectedTime?: number;
        reminderHours?: BookingReminderHours;
    }, jobId?: string): Promise<{
        skipped: boolean;
        messageId?: never;
    } | {
        messageId: string;
        skipped?: never;
    }>;
}
//# sourceMappingURL=booking-email.service.d.ts.map