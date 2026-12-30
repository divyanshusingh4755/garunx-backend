import { Types } from "mongoose";
import { Role } from "../types/rbac.js";
export declare const loadResearchEmailRequest: (requestId: string) => import("mongoose").Query<
  | (import("../models/family-research-request.model.js").IFamilyResearchRequest &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null,
  import("mongoose").Document<
    unknown,
    {},
    import("../models/family-research-request.model.js").IFamilyResearchRequest,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    import("../models/family-research-request.model.js").IFamilyResearchRequest &
    Required<{
      _id: Types.ObjectId;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  {},
  import("../models/family-research-request.model.js").IFamilyResearchRequest,
  "findOne",
  {}
>;
export declare function hasResearchPermission(
  adminId: string,
  permission: string,
  email?: string,
): Promise<boolean>;
export declare function isResearchEmailEligible(
  code: string,
  requestId: string | undefined,
  recipientId: string,
  role: Role,
  email: string,
): Promise<boolean>;
//# sourceMappingURL=family-research-email-access.service.d.ts.map
