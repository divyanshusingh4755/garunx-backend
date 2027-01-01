import type { NotificationCategory, NotificationPreferenceMode } from "../models/notification-template.model.js";
export declare const REQUIRED_NOTIFICATION_CATEGORIES: readonly NotificationCategory[];
export declare const OPTIONAL_ONLY_NOTIFICATION_CATEGORIES: readonly NotificationCategory[];
export declare const isValidPreferenceModeForCategory: (category: NotificationCategory, preferenceMode: NotificationPreferenceMode) => boolean;
/** Explicit marketing transport types must not be classified as required system notices.
 * Legacy SYSTEM transport for coupon templates remains supported.
 */
export declare const isValidNotificationTypeCategory: (type: string, category: NotificationCategory) => boolean;
//# sourceMappingURL=notification-policy.d.ts.map