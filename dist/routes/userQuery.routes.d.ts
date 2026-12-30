declare const router: import("express-serve-static-core").Router;
export declare const createUserQueryValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getMyQueriesValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getUserQueryByIdValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const sendUserQueryMessageValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const markUserQueryAsReadValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const getAllUserQueriesValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const sendAdminQueryReplyValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const updateUserQueryStatusValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const updateUserQueryPriorityValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const updateUserQueryCategoryValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const assignUserQueryValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export declare const deleteUserQueryValidation: (
  | ((
      req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => void)
  | import("express-validator").ValidationChain
)[];
export default router;
//# sourceMappingURL=userQuery.routes.d.ts.map
