declare const router: import("express-serve-static-core").Router;
export declare const createReviewValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const editReviewValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const moderateReviewValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getMyBookingReviewValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getMyReviewsValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getMyReceivedReviewsValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getCoordinatorReviewsValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getAllReviewsValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export default router;
//# sourceMappingURL=review.routes.d.ts.map
