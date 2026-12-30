import type { Request, Response, NextFunction } from "express";
type AccountAction = "read" | "status" | "export" | "verify_documents";
type AccountSource = "list" | "lookup" | "id" | "bodyId" | "exportIds";
export declare const requireAccountPermission: (
  action: AccountAction,
  source: AccountSource,
) => (req: Request, res: Response, next: NextFunction) => Promise<void>;
export {};
//# sourceMappingURL=account-rbac.d.ts.map
