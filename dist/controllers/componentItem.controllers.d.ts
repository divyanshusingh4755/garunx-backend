import type { Request, Response } from "express";
export declare const createComponentItem: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateComponentItem: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getComponentItemById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getComponentItemByIdAdmin: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllComponentItems: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllComponentItemsAdmin: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateComponentItemStatus: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportComponentItemsCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=componentItem.controllers.d.ts.map
