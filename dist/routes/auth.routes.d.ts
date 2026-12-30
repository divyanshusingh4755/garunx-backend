import type { Request, Response, NextFunction } from "express";
declare const router: import("express-serve-static-core").Router;
export declare const coordinatorIdValidation: (
  | ((req: Request, res: Response, next: NextFunction) => void)
  | import("express-validator").ValidationChain
)[];
export declare const coordinatorApprovalValidation: (
  | ((req: Request, res: Response, next: NextFunction) => void)
  | import("express-validator").ValidationChain
)[];
export declare const coordinatorAvailabilityValidation: (
  | ((req: Request, res: Response, next: NextFunction) => void)
  | import("express-validator").ValidationChain
)[];
export declare const coordinatorSettingsValidation: (
  | ((req: Request, res: Response, next: NextFunction) => void)
  | import("express-validator").ValidationChain
)[];
export declare const serviceableLocationsValidation: (
  | ((req: Request, res: Response, next: NextFunction) => void)
  | import("express-validator").ValidationChain
)[];
export declare const coordinatorListValidation: (
  | ((req: Request, res: Response, next: NextFunction) => void)
  | import("express-validator").ValidationChain
)[];
export default router;
//# sourceMappingURL=auth.routes.d.ts.map
