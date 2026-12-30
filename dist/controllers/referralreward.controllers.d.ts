import type { Request, Response } from "express";
export declare const getReferralInfo: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getReferralStats: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getReferralHistory: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getReferralRewards: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportReferralRewardsCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=referralreward.controllers.d.ts.map
