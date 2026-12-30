import type { Request, Response } from "express";
export declare function getEmailLogs(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function getEmailFailures(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function verifyEmailSMTP(
  _req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function getEmailHealth(
  _req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
export declare function retryExternalEmail(
  req: Request,
  res: Response,
): Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=email-monitoring.controller.d.ts.map
