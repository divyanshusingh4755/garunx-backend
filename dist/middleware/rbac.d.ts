import type { NextFunction, Request, Response } from "express";
export declare const requirePermission: (
  capability: string,
) => (req: Request, res: Response, next: NextFunction) => Promise<void>;
export declare const authorize: (
  capability: string,
) => (req: Request, res: Response, next: NextFunction) => Promise<void>;
//# sourceMappingURL=rbac.d.ts.map
