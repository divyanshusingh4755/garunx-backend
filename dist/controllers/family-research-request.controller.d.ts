import type { Request, Response, NextFunction } from "express";
export declare const createFamilyResearchRequest: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const getMyFamilyResearchRequests: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const getMyFamilyResearchRequestById: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const getAdminFamilyResearchRequests: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const getAdminFamilyResearchRequestById: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const completeFamilyResearchRequest: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const cancelFamilyResearchRequest: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
export declare const processFamilyResearchRefund: (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;
//# sourceMappingURL=family-research-request.controller.d.ts.map
