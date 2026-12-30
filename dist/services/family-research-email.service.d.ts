export declare class FamilyResearchEmailService {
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
//# sourceMappingURL=family-research-email.service.d.ts.map