import type { RequestHandler } from "express";
export declare function auditRbac(
  action: string,
  resourceType: string,
  target?: "id" | "userId" | "capability",
): RequestHandler;
//# sourceMappingURL=rbac-audit.d.ts.map
