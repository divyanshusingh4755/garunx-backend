export declare const templateCatalogue: import("../template/booking-notifications.js").BookingNotificationTemplateSeed[];
export declare function auditNotificationTemplates(): Promise<{
    expected: number;
    configured: number;
    issues: ({
        code: string;
        issue: string;
        variables?: never;
        field?: never;
    } | {
        code: string;
        issue: string;
        variables: string[];
        field?: never;
    } | {
        code: string;
        issue: string;
        field: "message" | "title" | "emailSubject" | "emailBody" | "pushTitle" | "pushMessage";
        variables?: never;
    })[];
}>;
export declare function seedMissingNotificationTemplates(): Promise<{
    expected: number;
    configured: number;
    issues: ({
        code: string;
        issue: string;
        variables?: never;
        field?: never;
    } | {
        code: string;
        issue: string;
        variables: string[];
        field?: never;
    } | {
        code: string;
        issue: string;
        field: "message" | "title" | "emailSubject" | "emailBody" | "pushTitle" | "pushMessage";
        variables?: never;
    })[];
}>;
//# sourceMappingURL=notification-template-catalogue.service.d.ts.map