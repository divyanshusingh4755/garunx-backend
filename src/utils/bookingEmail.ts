// Email-only helpers. No financial state is changed here.
export const BOOKING_EMAIL_CODES = new Set([
  "BOOKING_CONFIRMED",
  "BOOKING_LIFECYCLE",
  "BOOKING_ASSIGNMENT_REQUESTED",
  "BOOKING_ASSIGNED",
  "BOOKING_RESCHEDULED",
  "COORDINATOR_BOOKING_RESCHEDULED",
  "BOOKING_CANCELLED",
  "COORDINATOR_BOOKING_CANCELLED",
  "BOOKING_STARTED",
  "BOOKING_COMPLETED",
  "PAYMENT_FAILED",
  "PAYMENT_REFUNDED",
  "BOOKING_24_HOUR_REMINDER",
  "BOOKING_2_HOUR_REMINDER",
  "COORDINATOR_BOOKING_2_HOUR_REMINDER",
  "BOOKING_REVIEW_REQUIRED",
  "PAYMENT_EXPIRY_REMINDER",
  "COORDINATOR_BOOKING_24_HOUR_REMINDER",
  "COORDINATOR_BOOKING_ASSIGNED",
]);

export type BeneficiaryEvent = "confirmed" | "rescheduled" | "cancelled" | "completed" | "reminder";

export type BookingReminderHours = 2 | 24;
export const BOOKING_REMINDER_URGENT_MS = 2 * 60 * 60_000;
export const BOOKING_REMINDER_MAX_MS = 24 * 60 * 60_000;
export const PAYMENT_EXPIRY_REMINDER_MS = 30 * 60_000;

/** Non-overlapping windows, shared by cron generation and delivery. */
export function bookingReminderHours(
  scheduledAt: Date,
  now = Date.now(),
): BookingReminderHours | undefined {
  const remaining = scheduledAt.getTime() - now;
  if (!(remaining > 0 && remaining <= BOOKING_REMINDER_MAX_MS)) return undefined;
  return remaining <= BOOKING_REMINDER_URGENT_MS ? 2 : 24;
}

const activeStatuses = ["CONFIRMED", "ASSIGNED", "ASSIGNMENT_PENDING"];

export function isCurrentBeneficiaryEvent(
  event: BeneficiaryEvent,
  status: string,
  scheduledAt?: Date | null,
  expectedTime?: number,
  now = Date.now(),
  reminderHours?: BookingReminderHours,
) {
  switch (event) {
    case "cancelled":
      return status === "CANCELLED";
    case "completed":
      return status === "COMPLETED";
    case "confirmed":
    case "rescheduled":
      return (
        activeStatuses.includes(status) &&
        (expectedTime === undefined
          ? !scheduledAt
          : scheduledAt?.getTime() === expectedTime && expectedTime > now)
      );
    case "reminder":
      return (
        activeStatuses.includes(status) &&
        !!scheduledAt &&
        expectedTime === scheduledAt.getTime() &&
        reminderHours !== undefined &&
        bookingReminderHours(scheduledAt, now) === reminderHours
      );
  }
}

export function formatBookingDate(date: Date) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(date) + " IST"
  );
}

export function isCurrentReminder(
  code: string,
  status: string,
  paymentStatus: string,
  date: Date | null | undefined,
  expectedTime: number,
  now = Date.now(),
) {
  if (!date || date.getTime() !== expectedTime || expectedTime <= now) return false;
  if (code === "PAYMENT_EXPIRY_REMINDER")
    return (
      status === "PENDING_PAYMENT" &&
      paymentStatus === "PENDING" &&
      expectedTime - now <= PAYMENT_EXPIRY_REMINDER_MS
    );
  const hours = code.endsWith("_24_HOUR_REMINDER")
    ? 24
    : code.endsWith("_2_HOUR_REMINDER")
      ? 2
      : undefined;
  return (
    hours !== undefined &&
    bookingReminderHours(date, now) === hours &&
    paymentStatus === "PAID" &&
    activeStatuses.includes(status)
  );
}

interface ReceiptPayment {
  status: string;
  amountPaid?: number;
  currency?: string;
  paidAt?: Date;
}
export function receiptParagraphs(reference: string, payment: ReceiptPayment): string[] {
  if (
    !["PAID", "PARTIAL_REFUND", "REFUNDED"].includes(payment.status) ||
    typeof payment.amountPaid !== "number" ||
    !Number.isFinite(payment.amountPaid) ||
    payment.amountPaid < 0 ||
    !payment.paidAt ||
    !Number.isFinite(payment.paidAt.getTime())
  )
    return [];
  const currency = payment.currency ?? "INR";
  if (!/^[A-Z]{3}$/.test(currency)) return [];
  const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(
    payment.amountPaid,
  );
  return [
    "Payment receipt — " + reference,
    "Original amount paid: " + amount,
    "Payment received: " + formatBookingDate(payment.paidAt),
    ...(payment.status === "REFUNDED"
      ? [
          "Current payment status: Refunded. The amount above is the original payment, not the outstanding balance.",
        ]
      : payment.status === "PARTIAL_REFUND"
        ? ["Current payment status: Partially refunded. The amount above is the original payment."]
        : []),
    "Sign in to your GarunX account to view the invoice under your booking. This email is a payment receipt, not a tax invoice.",
  ];
}

export function beneficiaryContent(
  event: BeneficiaryEvent,
  reference: string,
  scheduledAt?: Date | null,
) {
  const title = {
    confirmed: "A GarunX booking has been arranged for you",
    rescheduled: "Your GarunX booking schedule has changed",
    cancelled: "Your GarunX booking has been cancelled",
    completed: "Your GarunX booking has been completed",
    reminder: "Upcoming GarunX booking reminder",
  }[event];
  return {
    title,
    paragraphs: [
      "Booking reference: " + reference,
      ...(scheduledAt && ["confirmed", "rescheduled", "reminder"].includes(event)
        ? ["Scheduled time: " + formatBookingDate(scheduledAt)]
        : []),
      "Contact the person who arranged the booking for details. If this message was unexpected, you can ignore it.",
    ],
  };
}
