import { FamilyResearchPaymentService } from "../services/family-research-payment.service.js";
import { BookingService } from "../services/booking.service.js";
import { BACKGROUND_JOBS as J } from "../background/job-definitions.js";
import { startManagedSchedule } from "../background/scheduler.js";
export const startBookingCronJobs = () => {
    startManagedSchedule("booking-payment-expiry", "* * * * *", [
        [J.paymentExpiry, () => BookingService.expirePendingPayments()],
    ]);
    startManagedSchedule("booking-processing", "* * * * *", [
        [J.pastDueBooking, () => BookingService.expirePastDueBookings()],
        [J.assignmentTimeout, () => BookingService.processAssignmentTimeouts()],
        [J.autoAssignment, () => BookingService.processAutoAssignments()],
        [J.bookingExceptions, () => BookingService.processBookingExceptions()],
    ]);
    startManagedSchedule("payment-reconciliation", "*/5 * * * *", [
        [J.paymentReconciliation, () => BookingService.reconcilePendingPayments()],
        [J.postPaymentFollowup, () => BookingService.processPostPaymentFollowups()],
    ]);
    // Slow research provider calls must not block the booking recovery schedule.
    startManagedSchedule("research-payment-reconciliation", "*/5 * * * *", [
        [
            J.researchPaymentReconciliation,
            () => FamilyResearchPaymentService.reconcilePendingPayments(),
        ],
    ]);
};
//# sourceMappingURL=booking.cron.js.map