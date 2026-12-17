import type { NotificationCategory, NotificationPreferenceMode } from "../models/notification-template.model.js";
import type { NotificationType } from "../models/notification.model.js";

interface ReviewNotificationTemplateSeed {
    code: string;
    type: NotificationType;
    category: NotificationCategory;
    preferenceMode: NotificationPreferenceMode;
    title: string;
    message: string;
    emailSubject?: string;
    emailBody?: string;
    pushTitle?: string;
    pushMessage?: string;
    isActive: boolean;
}

export const REVIEW_NOTIFICATION_TEMPLATES:
    ReviewNotificationTemplateSeed[] = [
        {
            code: "REVIEW_RECEIVED",
            type: "REVIEW",
            category: "REVIEW",
            preferenceMode: "OPTIONAL",
            title: "New review received",
            message: "You received a {{rating}}-star review for booking {{bookingReference}}.",
            emailSubject: "New review received",
            emailBody: "You have received a review. Sign in to GarunX to view the available details.",
            pushTitle: "New review received",
            pushMessage: "You received a {{rating}}-star review for {{bookingReference}}.",
            isActive: true,
        },
        {
            code: "REVIEW_REMOVED_BY_ADMIN",
            type: "REVIEW",
            category: "REVIEW",
            preferenceMode: "REQUIRED",
            title: "Review removed",
            message: "Your review for booking {{bookingReference}} was removed by an administrator. Reason: {{reason}}.",
            emailSubject: "Review removed",
            emailBody: "Your review has been removed by an administrator. Contact GarunX support if you have questions.",
            pushTitle: "Review removed",
            pushMessage: "Your review for {{bookingReference}} was removed by an administrator.",
            isActive: true,
        },
        { "code": "REVIEW_HIDDEN", "type": "REVIEW", "category": "REVIEW", "preferenceMode": "REQUIRED", "title": "Review hidden", "message": "Your review is no longer publicly visible. Sign in to GarunX to review its status.", "emailSubject": "Review hidden", "emailBody": "Your review is no longer publicly visible. Sign in to GarunX to review its status.", "pushTitle": "Review hidden", "pushMessage": "Your review is no longer publicly visible. Sign in to GarunX to review its status.", "isActive": true },
        { "code": "REVIEW_UNPUBLISHED", "type": "REVIEW", "category": "REVIEW", "preferenceMode": "REQUIRED", "title": "Review unpublished", "message": "Your review has been unpublished. Sign in to GarunX to review its status.", "emailSubject": "Review unpublished", "emailBody": "Your review has been unpublished. Sign in to GarunX to review its status.", "pushTitle": "Review unpublished", "pushMessage": "Your review has been unpublished. Sign in to GarunX to review its status.", "isActive": true },
        { "code": "REVIEW_PUBLISHED", "type": "REVIEW", "category": "REVIEW", "preferenceMode": "REQUIRED", "title": "Review published", "message": "Your review has been published again. Sign in to GarunX to review its status.", "emailSubject": "Review published", "emailBody": "Your review has been published again. Sign in to GarunX to review its status.", "pushTitle": "Review published", "pushMessage": "Your review has been published again. Sign in to GarunX to review its status.", "isActive": true },
    ];