export declare const BOOKING_EMAIL_CODES: Set<string>;
export type BeneficiaryEvent = "confirmed" | "rescheduled" | "cancelled" | "completed" | "reminder";
export declare function isCurrentBeneficiaryEvent(
  event: BeneficiaryEvent,
  status: string,
  scheduledAt?: Date | null,
  expectedTime?: number,
  now?: number,
): boolean;
export declare function formatBookingDate(date: Date): string;
export declare function isCurrentReminder(
  code: string,
  status: string,
  paymentStatus: string,
  date: Date | null | undefined,
  expectedTime: number,
  now?: number,
): boolean;
interface ReceiptPayment {
  status: string;
  amountPaid?: number;
  currency?: string;
  paidAt?: Date;
}
export declare function receiptParagraphs(reference: string, payment: ReceiptPayment): string[];
export declare function beneficiaryContent(
  event: BeneficiaryEvent,
  reference: string,
  scheduledAt?: Date | null,
): {
  title: string;
  paragraphs: string[];
};
export {};
//# sourceMappingURL=bookingEmail.d.ts.map
