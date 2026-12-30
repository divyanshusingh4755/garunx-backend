import type {
  NotificationCategory,
  NotificationPreferenceMode,
} from "../models/notification-template.model.js";
export declare const REQUIRED_NOTIFICATION_CATEGORIES: readonly NotificationCategory[];
export declare const OPTIONAL_ONLY_NOTIFICATION_CATEGORIES: readonly NotificationCategory[];
export declare const isValidPreferenceModeForCategory: (
  category: NotificationCategory,
  preferenceMode: NotificationPreferenceMode,
) => boolean;
//# sourceMappingURL=notification-policy.d.ts.map
