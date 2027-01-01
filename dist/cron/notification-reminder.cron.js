import { recoverNotificationDeliveries } from "../services/notification-recovery.service.js";
import { NotificationReminderService } from "../services/notification-reminder.service.js";
import { BACKGROUND_JOBS as J } from "../background/job-definitions.js";
import { startManagedSchedule } from "../background/scheduler.js";
// Each operation has independent error reporting; one reminder failure cannot suppress the other.
export const startNotificationReminderJob = () => {
    startManagedSchedule("notification-reminders", "*/10 * * * *", [
        [J.bookingReminder, () => NotificationReminderService.processUpcomingBookingReminders()],
        [J.paymentReminder, () => NotificationReminderService.processPaymentExpiryReminders()],
    ]);
    startManagedSchedule("notification-recovery", "* * * * *", [
        [J.notificationRecovery, recoverNotificationDeliveries],
    ]);
};
//# sourceMappingURL=notification-reminder.cron.js.map