import { AsyncLocalStorage } from "node:async_hooks";
import type { EmailFailureCode } from "./emailAuditPolicy.js";
export interface EmailAuditContext {
    acceptedAt?: Date;
    failureCode?: EmailFailureCode;
    onAccepted: (time: Date) => Promise<void>;
}
export declare const emailAuditContext: AsyncLocalStorage<EmailAuditContext>;
//# sourceMappingURL=emailAuditContext.d.ts.map