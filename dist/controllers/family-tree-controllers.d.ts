import type { Request, Response } from "express";
export declare const addFamilyMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getFamilyTree: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getFamilyMembers: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getFamilyMemberById: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateFamilyMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const deleteFamilyMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getFamilyTreeActivities: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getFamilyMemberActivities: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const restoreFamilyMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const exportFamilyMembersCsv: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const linkFamilyRelationship: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const unlinkFamilyRelationship: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getSharedFamilyTreeAccess: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getSharedFamilyTree: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateSharedSelfMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const addSharedFamilyMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const updateSharedBranchMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const deleteSharedChildMember: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const discoverExistingFamilyTrees: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
export declare const getDeletedFamilyMembers: (
  req: Request,
  res: Response,
) => Promise<Response<any, Record<string, any>>>;
//# sourceMappingURL=family-tree-controllers.d.ts.map
