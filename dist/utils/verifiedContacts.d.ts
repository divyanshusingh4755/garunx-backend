import { Role } from "../types/rbac.js";
type ContactUser = {
    role?: Role;
    email?: string | null;
    phoneNumber?: string | null;
    isEmailVerified?: boolean;
    verifiedPhoneNumber?: string | null;
    isOtpVerified?: boolean;
};
export declare function verifiedEmail(user: ContactUser): string | undefined;
export declare function verifiedPhone(user: ContactUser): string | undefined;
export declare function contactVerificationStatus(user: ContactUser): {
    isEmailVerified: boolean;
    isPhoneVerified: boolean;
    isContactFullyVerified: boolean;
};
export declare function canUseLoginIdentifier(user: ContactUser, identifier: string): boolean;
export declare const passwordRecoveryEmailFilter: () => {
    $or: ({
        isEmailVerified: boolean;
        role?: never;
    } | {
        role: Role;
        isEmailVerified: {
            $exists: boolean;
        };
    })[];
};
export {};
//# sourceMappingURL=verifiedContacts.d.ts.map