import { type ClientSession } from "mongoose";
export interface AuditEvent {
    actorId?: string;
    actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
    action: string;
    resourceType: string;
    resourceId?: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    requestId?: string;
}
export declare class AuditLogService {
    static record(event: AuditEvent, session?: ClientSession): Promise<void>;
}
//# sourceMappingURL=audit-log.service.d.ts.map