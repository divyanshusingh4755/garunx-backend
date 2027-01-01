export declare class NotificationReminderService {
    static processUpcomingBookingReminders(): Promise<{
        processed: number;
        failed: number;
    }>;
    static processPaymentExpiryReminders(): Promise<{
        processed: number;
        failed: number;
    }>;
}
//# sourceMappingURL=notification-reminder.service.d.ts.map