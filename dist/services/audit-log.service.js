import { Types } from "mongoose";
import { AuditLog } from "../models/audit-log.model.js";
function identifier(value, max) {
    if (typeof value !== "string" ||
        value.length > max ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/.test(value)) {
        throw new Error("Invalid audit identifier");
    }
    return value;
}
export class AuditLogService {
    // Callers must supply trusted identifiers, never request bodies or credentials.
    // For critical mutations pass the same MongoDB transaction session and propagate failures.
    static async record(event, session) {
        if (event.actorRole !== "SYSTEM" && !event.actorId)
            throw new Error("Audit actor required");
        if (event.actorId && !/^[a-fA-F0-9]{24}$/.test(event.actorId))
            throw new Error("Invalid audit actor");
        const document = new AuditLog({
            actorId: event.actorId ? new Types.ObjectId(event.actorId) : undefined,
            actorRole: event.actorRole,
            action: identifier(event.action, 100),
            resourceType: identifier(event.resourceType, 80),
            resourceId: event.resourceId === undefined ? undefined : identifier(event.resourceId, 128),
            outcome: event.outcome,
            requestId: event.requestId === undefined ? undefined : identifier(event.requestId, 128),
            occurredAt: new Date(),
        });
        await document.save(session ? { session } : {});
    }
}
//# sourceMappingURL=audit-log.service.js.map