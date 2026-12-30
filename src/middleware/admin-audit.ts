import type { RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { AuditLogService } from "../services/audit-log.service.js";

// Only explicit administrative routes opt in. Never capture request payloads.
export function auditAdmin(action: string, resourceType: string, target?: string): RequestHandler {
  return (req, res, next) => {
    const actorId = req.user?.userId;
    if (req.user?.role !== "ADMIN" || !actorId) {
      next();
      return;
    }
    const raw = target ? req.params[target] : undefined;
    const resourceId = typeof raw === "string" && /^[a-fA-F0-9]{24}$/.test(raw) ? raw : undefined;
    const requestId = randomUUID();
    res.once("finish", () => {
      const status = res.statusCode;
      const outcome =
        status >= 200 && status < 300
          ? "SUCCESS"
          : status === 401 || status === 403
            ? "DENIED"
            : "FAILURE";
      void AuditLogService.record({
        actorId,
        actorRole: "ADMIN",
        action,
        resourceType,
        ...(resourceId ? { resourceId } : {}),
        requestId,
        outcome,
      }).catch(() => console.error("Administrator audit write failed", requestId, action));
    });
    next();
  };
}
