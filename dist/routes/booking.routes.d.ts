declare const router: import("express-serve-static-core").Router;
export declare const coordinatorSelectionConfigValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const bookingStatsValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export default router;
//# sourceMappingURL=booking.routes.d.ts.map
