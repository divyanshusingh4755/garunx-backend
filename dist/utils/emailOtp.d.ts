export declare const OTP_TTL_MS: number;
export declare const OTP_COOLDOWN_MS: number;
export declare const OTP_MAX_ATTEMPTS = 5;
export declare const GRANT_TTL_MS: number;
export declare function generateOtp(): string;
export declare function otpDigest(
  purpose: "register" | "reset",
  email: string,
  role: string,
  otp: string,
): string;
export declare function generateGrant(): string;
export declare function grantDigest(purpose: "profile" | "reset", token: string): string;
//# sourceMappingURL=emailOtp.d.ts.map
