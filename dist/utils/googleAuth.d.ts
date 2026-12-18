export declare class SocialAuthError extends Error {
    readonly statusCode: number;
    constructor(message: string, statusCode: number);
}
export declare function verifyGoogleIdentity(idToken: string): Promise<{
    subject: string;
    email: string;
}>;
//# sourceMappingURL=googleAuth.d.ts.map