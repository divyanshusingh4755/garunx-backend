/** A durable chat event stores the message ID, not the private preview. */
export declare function deliverChatNotification(messageId: string, expectedRecipient?: string): Promise<{
    attempted: number;
    successCount: number;
    failureCount: number;
    deactivatedCount: number;
} | {
    skipped: boolean;
}>;
//# sourceMappingURL=chat-notification-delivery.service.d.ts.map