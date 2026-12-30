import type { Request, Response } from "express";
export declare const createSubServiceComponent: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateSubServiceComponent: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllSubServiceComponents: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllSubServiceComponentsAdmin: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getSubServiceComponentById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const toggleSubServiceComponent: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=subservices.controllers.d.ts.map
