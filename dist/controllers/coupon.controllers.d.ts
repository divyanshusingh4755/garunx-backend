import type { Request, Response } from "express";
export declare const createCoupon: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateCoupon: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const validateCoupon: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getCouponById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const deleteCoupon: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const toggleCouponStatus: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAllCoupons: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getAvailableCoupons: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportCouponsCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=coupon.controllers.d.ts.map
