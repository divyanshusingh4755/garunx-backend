import { type BeneficiaryEvent } from "../utils/bookingEmail.js";
export declare class BookingEmailService {
  static queueBeneficiary(
    bookingId: string,
    eventId: string,
    event: BeneficiaryEvent,
    scheduledAt?: Date,
  ): Promise<void>;
  static deliverBeneficiary(data: {
    bookingId: string;
    event: BeneficiaryEvent;
    recipientHash: string;
    expectedTime?: number;
  }): Promise<
    | {
        skipped: boolean;
        messageId?: never;
      }
    | {
        messageId: string;
        skipped?: never;
      }
  >;
}
//# sourceMappingURL=booking-email.service.d.ts.map
