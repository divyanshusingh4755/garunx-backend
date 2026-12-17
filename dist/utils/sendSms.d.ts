export declare function normalizeIndianPhone(value: string): string;
export declare function phoneAliases(value: string): string[];
export declare class SmsDeliveryError extends Error {
    readonly statusCode = 503;
    constructor();
}
export declare function sendRegistrationSms(phone: string, otp: string): Promise<void>;
//# sourceMappingURL=sendSms.d.ts.map