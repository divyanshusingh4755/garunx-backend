/** Never blindly retry a finished BullMQ job. Restore acknowledged email state first. */
export declare function recoverNotificationDeliveries(now?: Date): Promise<{
    processed: number;
    failed: number;
}>;
//# sourceMappingURL=notification-recovery.service.d.ts.map