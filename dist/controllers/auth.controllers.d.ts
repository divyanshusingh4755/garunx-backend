import type { Request, Response } from "express";
export declare const register: (req: Request, res: Response) => Promise<void>;
export declare const socialAuth: (req: Request, res: Response) => Promise<void>;
export declare const verifyOtp: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const resendOtp: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const login: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const refreshToken: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const logout: (req: Request, res: Response) => Promise<void>;
export declare const forgotPassword: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const resetPassword: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const changePassword: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const getAllUsers: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const getAllAdminUsers: (req: Request, res: Response) => Promise<void>;
export declare const updateAdminProfile: (req: Request, res: Response) => Promise<void>;
export declare const updateAdminStatus: (req: Request, res: Response) => Promise<void>;
export declare const getUserById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const getUserByEmailOrPhone: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const deactivateUser: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const completeProfile: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const updateProfile: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const uploadSingle: (req: Request, res: Response) => Promise<void>;
export declare const uploadMutliple: (req: Request, res: Response) => Promise<void>;
export declare const submitVerificationDocuments: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const approveOrRejectDocs: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getCurrentUser: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const updateCoordinatorApproval: (req: Request, res: Response) => Promise<void>;
export declare const updateCoordinatorAvailability: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const updateCoordinatorSettings: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const updateServiceableLocations: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>> | undefined>;
export declare const getCoordinatorById: (req: Request, res: Response) => Promise<void>;
export declare const getCoordinators: (req: Request, res: Response) => Promise<void>;
export declare const createAdmin: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportUsersCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportAdminUsersCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const coordinatorUnavailableDates: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=auth.controllers.d.ts.map
