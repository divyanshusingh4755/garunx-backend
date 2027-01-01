import { Role } from "../types/rbac.js";
import type { ClientSession } from "mongoose";
export declare class AccountEmailService {
    static queueAccountNotice(params: {
        recipientId: string;
        recipientRole: Role;
        templateCode: string;
        dedupeKey: string;
        variables?: Record<string, string | number | boolean | Date | null | undefined>;
        email?: boolean;
        push?: boolean;
    }): Promise<void>;
    static notify(userId: string, role: Role, code: string, eventId: string, email: boolean): Promise<void>;
    static notifyAdmins(permission: string, code: string, eventId: string): Promise<void>;
    static applicationEmail(applicationId: string, event: "submitted" | "approved" | "rejected", session?: ClientSession): Promise<void>;
}
//# sourceMappingURL=account-email.service.d.ts.map