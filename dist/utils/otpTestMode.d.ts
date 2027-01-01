import { Role } from "../types/rbac.js";
/** Expose codes only in an explicitly enabled, isolated non-production environment. */
export declare function isOtpTestMode(): boolean;
/** Password recovery exposes credentials only for explicitly allowlisted test identities. */
export declare function canExposeResetOtp(email: string, role: Role): boolean;
//# sourceMappingURL=otpTestMode.d.ts.map