import type { Request, Response } from "express";
export declare function listAdminRefunds(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function getAdminRefund(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function exportAdminRefundsCsv(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=admin-refund.controller.d.ts.map
