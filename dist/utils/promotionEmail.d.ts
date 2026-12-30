export declare const PROMOTION_EMAIL_CODES: Set<string>;
export declare function promotionalEmailAllowed(
  preference:
    | {
        promotionalEmailConsent?: boolean;
        categories?: {
          promotional?: boolean;
        };
        channels?: {
          email?: boolean;
        };
      }
    | null
    | undefined,
): boolean;
export type CouponEmailState = {
  name: string;
  couponCode: string;
  applicableOn: string;
  assignedUserId?: unknown;
  discount: number;
  discountType: string;
  usageLimit: number;
  usedCount: number;
  validFrom?: Date | null;
  validTill?: Date | null;
  minOrderAmount: number;
  maxDiscountAmount?: number | null;
  isFirstOrderOnly: boolean;
  isActive: boolean;
};
export declare function couponEmailCurrent(
  code: string,
  coupon: CouponEmailState,
  recipientId: string,
  now?: Date,
): boolean;
export declare function couponVariables(coupon: CouponEmailState): {
  couponName: string;
  couponCode: string;
  discountText: string;
  validityText: string;
};
export declare function couponEmailContent(
  code: string,
  coupon?: CouponEmailState,
): {
  title: string;
  paragraphs: string[];
} | null;
//# sourceMappingURL=promotionEmail.d.ts.map
