import type { NotificationCategory, NotificationPreferenceMode } from "../models/notification-template.model.js";
import type { NotificationType } from "../models/notification.model.js";

interface AuthNotificationTemplateSeed {
    code: string;
    type: NotificationType;
    category: NotificationCategory;
    preferenceMode: NotificationPreferenceMode;
    title: string;
    message: string;
    emailSubject: string;
    emailBody: string;
    pushTitle: string;
    pushMessage: string;
    isActive: boolean;
}

export const AUTH_NOTIFICATION_TEMPLATES:
    AuthNotificationTemplateSeed[] = [
        {
            code: "AUTH_SECURITY_SESSION_REVOKED",
            type: "SYSTEM",
            category: "SYSTEM",
            preferenceMode: "REQUIRED",
            title: "Security alert",
            message: "Suspicious session activity was detected. For your security, all active sessions were revoked. Please sign in again and change your password if you did not perform this action.",
            emailSubject: "Security alert on your account",
            emailBody: "Suspicious session activity was detected on your account. For your security, all active sessions were revoked. Please sign in again. If this was not you, change your password immediately.",
            pushTitle: "Security alert",
            pushMessage: "Suspicious session activity was detected and all active sessions were revoked.",
            isActive: true,
        },

        {
            code: "AUTH_PASSWORD_UPDATED",
            type: "SYSTEM",
            category: "SYSTEM",
            preferenceMode: "REQUIRED",
            title: "Password updated",
            message: "Your account password was {{action}} successfully. All previous sessions have been signed out for security.",
            emailSubject: "Your password was updated",
            emailBody: "Your account password was {{action}} successfully. All previous sessions have been signed out for security. If you did not perform this action, contact support immediately.",
            pushTitle: "Password updated",
            pushMessage: "Your password was {{action}} successfully. Previous sessions were signed out.",
            isActive: true,
        },

        {
            code: "AUTH_ACCOUNT_STATUS_CHANGED",
            type: "SYSTEM",
            category: "SYSTEM",
            preferenceMode: "REQUIRED",
            title: "Account status updated",
            message: "Your account has been {{accountStatus}}.",
            emailSubject: "Your account status was updated",
            emailBody: "Your account has been {{accountStatus}}. If you believe this change is incorrect, please contact support.",
            pushTitle: "Account status updated",
            pushMessage: "Your account has been {{accountStatus}}.",
            isActive: true,
        },

        {
            code: "AUTH_VERIFICATION_STATUS_CHANGED",
            type: "SYSTEM",
            category: "SYSTEM",
            preferenceMode: "REQUIRED",
            title: "{{verificationType}} verification updated",
            message: "Your {{verificationType}} verification is {{status}}. {{details}}",
            emailSubject: "{{verificationType}} verification updated",
            emailBody: "Your {{verificationType}} verification is {{status}}. {{details}}",
            pushTitle: "Verification updated",
            pushMessage: "Your {{verificationType}} verification is {{status}}.",
            isActive: true,
        },

        {
            code: "AUTH_COORDINATOR_APPROVAL_CHANGED",
            type: "SYSTEM",
            category: "SYSTEM",
            preferenceMode: "REQUIRED",
            title: "Coordinator approval updated",
            message: "Your coordinator approval status is {{status}}. {{details}}",
            emailSubject: "Coordinator approval status updated",
            emailBody: "Your coordinator approval status is {{status}}. {{details}}",
            pushTitle: "Coordinator status updated",
            pushMessage: "Your coordinator approval status is {{status}}.",
            isActive: true,
        },
        { "code": "AUTH_WELCOME", "type": "SYSTEM", "category": "SYSTEM", "preferenceMode": "REQUIRED", "title": "Welcome to GarunX", "message": "Your account is ready. Sign in to explore services and manage your bookings.", "emailSubject": "Welcome to GarunX", "emailBody": "Your account is ready. Sign in to explore services and manage your bookings.", "pushTitle": "Welcome to GarunX", "pushMessage": "Your account is ready. Sign in to explore services and manage your bookings.", "isActive": true },
        { "code": "AUTH_COORDINATOR_WELCOME", "type": "SYSTEM", "category": "SYSTEM", "preferenceMode": "REQUIRED", "title": "Welcome to GarunX", "message": "Your coordinator profile is registered and awaiting approval. Complete your verification details in your account.", "emailSubject": "Welcome to GarunX", "emailBody": "Your coordinator profile is registered and awaiting approval. Complete your verification details in your account.", "pushTitle": "Welcome to GarunX", "pushMessage": "Your coordinator profile is registered and awaiting approval. Complete your verification details in your account.", "isActive": true },
        { "code": "AUTH_COORDINATOR_PENDING_ADMIN", "type": "SYSTEM", "category": "SYSTEM", "preferenceMode": "REQUIRED", "title": "Coordinator approval required", "message": "A new coordinator profile is awaiting review. Sign in to the admin dashboard to review it.", "emailSubject": "Coordinator approval required", "emailBody": "A new coordinator profile is awaiting review. Sign in to the admin dashboard to review it.", "pushTitle": "Coordinator approval required", "pushMessage": "A new coordinator profile is awaiting review. Sign in to the admin dashboard to review it.", "isActive": true },
        { "code": "AUTH_ADMIN_CREATED", "type": "SYSTEM", "category": "SYSTEM", "preferenceMode": "REQUIRED", "title": "Your GarunX admin account is ready", "message": "Your administrator account has been created. Contact your administrator for access instructions. Permissions must be assigned before you can access protected modules.", "emailSubject": "Your GarunX admin account is ready", "emailBody": "Your administrator account has been created. Contact your administrator for access instructions. Permissions must be assigned before you can access protected modules.", "pushTitle": "Your GarunX admin account is ready", "pushMessage": "Your administrator account has been created. Contact your administrator for access instructions. Permissions must be assigned before you can access protected modules.", "isActive": true },
        { "code": "AUTH_ADMIN_APPLICATION_PENDING", "type": "SYSTEM", "category": "SYSTEM", "preferenceMode": "REQUIRED", "title": "Admin application awaiting review", "message": "A new administrator application is awaiting review. Sign in to the admin dashboard to review it.", "emailSubject": "Admin application awaiting review", "emailBody": "A new administrator application is awaiting review. Sign in to the admin dashboard to review it.", "pushTitle": "Admin application awaiting review", "pushMessage": "A new administrator application is awaiting review. Sign in to the admin dashboard to review it.", "isActive": true },
    ];