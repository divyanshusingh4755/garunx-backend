import type { Request, Response } from "express";
export declare const submitAdminApplication: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const listAdminApplications: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const decideAdminApplication: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=admin-application.controller.d.ts.map
