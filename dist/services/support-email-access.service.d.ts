import { Types } from "mongoose";
import { Role } from "../types/rbac.js";
export declare const loadSupportQuery: (referenceId: string) => import("mongoose").Query<
  | (import("../models/userQuery.model.js").IUserQuery &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null,
  import("mongoose").Document<
    unknown,
    {},
    import("../models/userQuery.model.js").IUserQuery,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    import("../models/userQuery.model.js").IUserQuery &
    Required<{
      _id: Types.ObjectId;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  {},
  import("../models/userQuery.model.js").IUserQuery,
  "findOne",
  {}
>;
export declare const loadSupportReview: (referenceId: string) => import("mongoose").Query<
  | (import("../models/review.model.js").IReview &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null,
  import("mongoose").Document<
    unknown,
    {},
    import("../models/review.model.js").IReview,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    import("../models/review.model.js").IReview &
    Required<{
      _id: Types.ObjectId;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  {},
  import("../models/review.model.js").IReview,
  "findOne",
  {}
>;
export declare function isSupportAdmin(id: string, email?: string): Promise<boolean>;
export declare function authorizedSupportEmail(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  role: Role,
  email: string,
): Promise<{
  title: string;
  paragraphs: string[];
} | null>;
//# sourceMappingURL=support-email-access.service.d.ts.map
