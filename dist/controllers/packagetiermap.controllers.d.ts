import type { Request, Response } from "express";
export declare const bulkUpsertPackageTierMappings: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const replacePackageTierMappings: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getServicesByPackageAndTier: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updatePackageTierService: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=packagetiermap.controllers.d.ts.map
