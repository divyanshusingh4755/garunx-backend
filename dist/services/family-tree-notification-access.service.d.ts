import { Types } from "mongoose";
import { Role } from "../types/rbac.js";
export declare const loadAccessRequest: (requestId: string) => import("mongoose").Query<
  | (import("../models/family-tree-access-request.model.js").IFamilyTreeAccessRequest &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null,
  import("mongoose").Document<
    unknown,
    {},
    import("../models/family-tree-access-request.model.js").IFamilyTreeAccessRequest,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    import("../models/family-tree-access-request.model.js").IFamilyTreeAccessRequest &
    Required<{
      _id: Types.ObjectId;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  {},
  import("../models/family-tree-access-request.model.js").IFamilyTreeAccessRequest,
  "findOne",
  {}
>;
type AccessRequest = NonNullable<Awaited<ReturnType<typeof loadAccessRequest>>>;
export declare function currentAccessState(
  request: AccessRequest,
  type: string,
  status: string,
): Promise<boolean>;
export declare function findInvitationRecipient(request: AccessRequest): Promise<
  | (import("../models/user.model.js").IUser &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null
>;
export declare function accessRecipient(
  request: AccessRequest,
  target: "owner" | "requester" | "invitee",
): Promise<
  | (import("../models/user.model.js").IUser &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null
>;
export declare function isFamilyTreeEmailEligible(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  email: string,
  role: Role,
): Promise<boolean>;
export declare function queueExternalInvitation(request: AccessRequest): Promise<void>;
export declare function deliverExternalInvitation(data: {
  requestId: string;
  recipientHash: string;
}): Promise<
  | {
      skipped: boolean;
      messageId?: never;
    }
  | {
      messageId: string;
      skipped?: never;
    }
>;
export {};
//# sourceMappingURL=family-tree-notification-access.service.d.ts.map
