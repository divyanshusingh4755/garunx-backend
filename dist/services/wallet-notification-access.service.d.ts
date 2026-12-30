import { Role } from "../types/rbac.js";
export declare function isWithdrawalApprover(userId: string): Promise<boolean>;
export declare function isFinancialEmailEligible(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  role: Role,
): Promise<boolean>;
//# sourceMappingURL=wallet-notification-access.service.d.ts.map
