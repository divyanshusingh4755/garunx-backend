export declare function notificationAdminHasPermission(id: string, permission: string): Promise<boolean>;
export declare function notifyPermissionedAdmins(params: {
    permission: string;
    code: string;
    eventId: string;
    referenceId: string;
    variables?: Record<string, string>;
}): Promise<void>;
//# sourceMappingURL=notification-admin-recipient.service.d.ts.map