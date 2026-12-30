import { randomUUID } from "node:crypto";
import { AuditLogService } from "../services/audit-log.service.js";
import { isCapability } from "../config/rbac-capabilities.js";
// Register after authentication but before authorization and validation.
// This records HTTP outcomes, not a transactional proof of a database mutation.
export function auditRbac(action, resourceType, target) {
    return (req, res, next) => {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        if (!actorId ||
            (actorRole !== "ADMIN" && actorRole !== "USER" && actorRole !== "COORDINATOR")) {
            next();
            return;
        }
        const raw = target ? req.params[target] : undefined;
        const resourceId = resourceType === "MenuConfig"
            ? "admin"
            : typeof raw === "string" &&
                (target === "capability" ? isCapability(raw) : /^[a-fA-F0-9]{24}$/.test(raw))
                ? raw
                : undefined;
        const requestId = randomUUID();
        res.once("finish", () => {
            const status = res.statusCode;
            const outcome = status >= 200 && status < 300
                ? "SUCCESS"
                : status === 401 || status === 403
                    ? "DENIED"
                    : "FAILURE";
            void AuditLogService.record({
                actorId,
                actorRole,
                action,
                resourceType,
                ...(resourceId ? { resourceId } : {}),
                requestId,
                outcome,
            }).catch(() => console.error("RBAC audit write failed", requestId, action));
        });
        next();
    };
}
//# sourceMappingURL=rbac-audit.js.map