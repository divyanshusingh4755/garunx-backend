export declare class FamilyTreeNotificationService {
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
//# sourceMappingURL=family-tree-notification.service.d.ts.map