export declare class SupportEmailService {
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
//# sourceMappingURL=support-email.service.d.ts.map