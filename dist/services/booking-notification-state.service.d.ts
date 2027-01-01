import { Role } from "../types/rbac.js";
/** Checks volatile booking messages again immediately before provider delivery. */
export declare function isCurrentBookingNotification(notification: {
    templateCode?: string;
    referenceId?: any;
    recipientId: any;
    recipientRole: Role;
    dedupeKey?: string;
}): Promise<boolean>;
//# sourceMappingURL=booking-notification-state.service.d.ts.map