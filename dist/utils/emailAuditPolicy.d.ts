export declare const EMAIL_LOG_STATUSES: readonly [
  "PROCESSING",
  "SMTP_ACCEPTED",
  "FAILED",
  "SKIPPED",
  "UNKNOWN",
];
export type EmailLogStatus = (typeof EMAIL_LOG_STATUSES)[number];
export declare const EMAIL_LOG_KINDS: readonly [
  "NOTIFICATION",
  "ADMIN_APPLICATION",
  "BOOKING_BENEFICIARY",
  "FAMILY_TREE_INVITATION",
  "OTP_REGISTER",
  "OTP_RESET",
  "DIRECT",
];
export type EmailLogKind = (typeof EMAIL_LOG_KINDS)[number];
export declare const EMAIL_FAILURE_CODES: readonly [
  "SMTP_CONFIG",
  "SMTP_AUTH",
  "SMTP_NETWORK",
  "SMTP_TEMPORARY",
  "SMTP_REJECTED",
  "SMTP_UNKNOWN",
  "INVALID_INPUT",
  "PROCESSING_FAILED",
  "DELIVERY_BUSY",
  "STALE_OR_INELIGIBLE",
  "ALREADY_ACCEPTED",
  "ACCEPTANCE_UNCERTAIN",
];
export type EmailFailureCode = (typeof EMAIL_FAILURE_CODES)[number];
export declare function safeFailureCode(error: unknown): EmailFailureCode;
export declare function retentionDays(value?: string | undefined): number;
export declare const expiryDate: (days: number) => Date;
export declare const safeId: (value: unknown) => string | undefined;
export declare const safeTemplateCode: (value: unknown) => string | undefined;
export declare function safeQueueJobId(value: unknown): string | undefined;
//# sourceMappingURL=emailAuditPolicy.d.ts.map
