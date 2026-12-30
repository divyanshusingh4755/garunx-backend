import { Types } from "mongoose";
import { Role } from "../types/rbac.js";
export declare const loadEmailCoupon: (id: string) => import("mongoose").Query<
  | (import("../models/coupon.model.js").ICoupon &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      })
  | null,
  import("mongoose").Document<
    unknown,
    {},
    import("../models/coupon.model.js").ICoupon,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    import("../models/coupon.model.js").ICoupon &
    Required<{
      _id: Types.ObjectId;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  {},
  import("../models/coupon.model.js").ICoupon,
  "findOne",
  {}
>;
export declare function hasPromotionalConsent(userId: string): Promise<boolean>;
export declare function eligibleCouponRecipient(
  code: string,
  coupon: NonNullable<Awaited<ReturnType<typeof loadEmailCoupon>>>,
  recipientId: string,
): Promise<boolean>;
export declare function authorizedPromotionEmail(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  role: Role,
  email: string,
): Promise<{
  title: string;
  paragraphs: string[];
} | null>;
//# sourceMappingURL=promotion-email-access.service.d.ts.map
