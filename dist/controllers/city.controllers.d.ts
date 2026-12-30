import type { Request, Response } from "express";
export declare const createCity: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateCity: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllCity: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllCitiesAdmin: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getCityById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const deleteCity: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportCitiesCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=city.controllers.d.ts.map
