import { type ContactType } from "../models/contact-verification.model.js";
import { Role } from "../types/rbac.js";
type Actor = {
    userId: string;
    role: Role;
};
type Input = {
    type: ContactType;
    email?: string;
    phoneNumber?: string;
    currentPassword?: string;
    proofType?: ContactType;
};
export declare class ContactVerificationService {
    static send(actor: Actor, input: Input): Promise<{
        currentContactOtp?: string | undefined;
        otp?: string;
        otpTestMode?: boolean;
        requestId: `${string}-${string}-${string}-${string}-${string}`;
        type: ContactType;
        expiresAt: Date;
        resendAvailableAt: Date;
        requiresCurrentContactOtp: boolean;
        proofType: ContactType | "PASSWORD";
        delivery: string;
    }>;
    static resend(actor: Actor, requestId: string): Promise<{
        currentContactOtp?: string | undefined;
        otp?: string;
        otpTestMode?: boolean;
        requestId: `${string}-${string}-${string}-${string}-${string}`;
        type: ContactType;
        expiresAt: Date;
        resendAvailableAt: Date;
        requiresCurrentContactOtp: boolean;
        proofType: ContactType | "PASSWORD";
        delivery: string;
    }>;
    static verify(actor: Actor, requestId: string, otp: string, currentContactOtp?: string): Promise<{
        isEmailVerified: boolean;
        isPhoneVerified: boolean;
        isContactFullyVerified: boolean;
    } & {
        email?: string;
        phoneNumber?: string;
        requiresLogin: boolean;
    }>;
}
export {};
//# sourceMappingURL=contact-verification.service.d.ts.map