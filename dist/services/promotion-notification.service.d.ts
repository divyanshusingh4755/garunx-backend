export declare class PromotionNotificationService {
    private static notify;
    static handle(params: {
        eventId: string;
        eventType: string;
        aggregateId: string;
        payload: Record<string, unknown>;
    }): Promise<{
        skipped: boolean;
        processed?: never;
    } | {
        processed: boolean;
        skipped?: never;
    }>;
}
//# sourceMappingURL=promotion-notification.service.d.ts.map