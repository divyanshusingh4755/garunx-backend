import { Role } from "../types/rbac.js";
export declare class AccountEmailService {
  static notify(
    userId: string,
    role: Role,
    code: string,
    eventId: string,
    email: boolean,
  ): Promise<void>;
  static notifyAdmins(permission: string, code: string, eventId: string): Promise<void>;
  static applicationEmail(
    applicationId: string,
    event: "submitted" | "approved" | "rejected",
  ): Promise<void>;
}
//# sourceMappingURL=account-email.service.d.ts.map
