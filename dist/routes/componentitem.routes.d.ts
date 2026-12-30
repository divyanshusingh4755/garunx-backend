declare const router: import("express-serve-static-core").Router;
export declare const componentItemValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const updateComponentItemValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export default router;
//# sourceMappingURL=componentitem.routes.d.ts.map
