import { type EmailLogKind, type EmailFailureCode } from "../utils/emailAuditPolicy.js";
export declare class EmailDeliveryBusyError extends Error {
  readonly emailFailureCode = "DELIVERY_BUSY";
  constructor();
}
type QueueMeta = {
  kind: EmailLogKind;
  notificationId: string | undefined;
  referenceId: string | undefined;
  templateCode: string | undefined;
  jobId: string;
  attempt: number;
  maxAttempts: number;
};
export declare function runQueuedEmail<T>(
  meta: QueueMeta,
  deliver: () => Promise<T>,
  reconcile: (time: Date) => Promise<void>,
): Promise<
  | T
  | {
      skipped: true;
      reason: string;
    }
>;
export declare function beginDirectEmail(kind: EmailLogKind): Promise<{
  id: string;
  startedAt: Date;
} | null>;
export declare function finishDirectEmail(
  log: {
    id: string;
    startedAt: Date;
  } | null,
  accepted: boolean,
  errorCode?: EmailFailureCode,
): Promise<void>;
export {};
//# sourceMappingURL=email-delivery-audit.service.d.ts.map
