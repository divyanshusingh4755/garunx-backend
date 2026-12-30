import type { Request, Response, NextFunction } from "express";
export declare function getHomepage(_req: Request, res: Response, next: NextFunction): Promise<void>;
export declare function getAdminHomepage(_req: Request, res: Response, next: NextFunction): Promise<void>;
export declare function getHomepageSection(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function updateHomepage(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function updateHomepageSection(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function createHomepageEnquiry(req: Request, res: Response, next: NextFunction): Promise<void>;
export declare function getHomepageEnquiries(req: Request, res: Response, next: NextFunction): Promise<void>;
export declare function getHomepageEnquiry(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
export declare function updateHomepageEnquiryStatus(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
//# sourceMappingURL=homepage.controllers.d.ts.map