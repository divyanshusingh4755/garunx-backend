import type { Request, Response } from "express";
export declare const getTheme: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateTheme: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportBrandingCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=brand.controllers.d.ts.map
