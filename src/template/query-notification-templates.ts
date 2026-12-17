import type { NotificationCategory, NotificationPreferenceMode } from "../models/notification-template.model.js";
import type { NotificationType } from "../models/notification.model.js";

interface QueryNotificationTemplateSeed {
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

export const QUERY_NOTIFICATION_TEMPLATES:
    QueryNotificationTemplateSeed[] = [
        {
            code: "QUERY_ADMIN_REPLIED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "Support replied",
            message: "You have a new reply on query {{queryReference}} — {{subject}}.",
            emailSubject: "Support replied",
            emailBody: "Support has replied to your query. Sign in to GarunX to read the response.",
            pushTitle: "Support replied",
            pushMessage: "You have a new reply on {{queryReference}}.",
            isActive: true,
        },

        {
            code: "QUERY_REQUESTER_REPLIED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "New query reply",
            message: "A requester replied to {{queryReference}} — {{subject}}.",
            emailSubject: "New support query reply",
            emailBody: "A requester has replied to a query assigned to you. Open the authorized GarunX dashboard.",
            pushTitle: "New query reply",
            pushMessage: "New reply received on {{queryReference}}.",
            isActive: true,
        },

        {
            code: "QUERY_ASSIGNED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "Query assigned",
            message: "Query {{queryReference}} — {{subject}} has been assigned to you.",
            emailSubject: "Support query assigned",
            emailBody: "A support query has been assigned to you. Open the authorized GarunX dashboard.",
            pushTitle: "Query assigned",
            pushMessage: "{{queryReference}} has been assigned to you.",
            isActive: true,
        },

        {
            code: "QUERY_RESOLVED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "Query resolved",
            message: "Your query {{queryReference}} — {{subject}} has been marked as resolved.",
            emailSubject: "Support query resolved",
            emailBody: "Your support query has been marked resolved. Sign in to GarunX to review its status.",
            pushTitle: "Query resolved",
            pushMessage: "{{queryReference}} has been resolved.",
            isActive: true,
        },

        {
            code: "QUERY_REJECTED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "Query rejected",
            message: "Your query {{queryReference}} — {{subject}} was rejected. Reason: {{reason}}.",
            emailSubject: "Support query rejected",
            emailBody: "Your support query has been rejected. Sign in to GarunX to review the available details.",
            pushTitle: "Query rejected",
            pushMessage: "{{queryReference}} was rejected.",
            isActive: true,
        },

        {
            code: "QUERY_REOPENED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "Query reopened",
            message: "Your query {{queryReference}} — {{subject}} has been reopened and is being reviewed again.",
            emailSubject: "Support query reopened",
            emailBody: "Your support query has been reopened. Sign in to GarunX to review its status.",
            pushTitle: "Query reopened",
            pushMessage: "{{queryReference}} has been reopened.",
            isActive: true,
        },

        {
            code: "QUERY_DELETED",
            type: "QUERY",
            category: "QUERY",
            preferenceMode: "REQUIRED",
            title: "Query removed",
            message: "Your query {{queryReference}} — {{subject}} was removed by support. Reason: {{reason}}.",
            emailSubject: "Support query removed",
            emailBody: "Your support query has been removed. Contact GarunX support if you have questions.",
            pushTitle: "Query removed",
            pushMessage: "{{queryReference}} was removed by support.",
            isActive: true,
        },
        {"code": "QUERY_CREATED", "type": "QUERY", "category": "QUERY", "preferenceMode": "REQUIRED", "title": "Support query received", "message": "Your support query has been received. Sign in to GarunX to review the conversation.", "emailSubject": "Support query received", "emailBody": "Your support query has been received. Sign in to GarunX to review the conversation.", "pushTitle": "Support query received", "pushMessage": "Your support query has been received. Sign in to GarunX to review the conversation.", "isActive": true},
        {"code": "QUERY_NEW_ADMIN", "type": "QUERY", "category": "QUERY", "preferenceMode": "REQUIRED", "title": "New support query", "message": "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.", "emailSubject": "New support query", "emailBody": "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.", "pushTitle": "New support query", "pushMessage": "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.", "isActive": true},
        {"code": "QUERY_UNASSIGNED_REPLY", "type": "QUERY", "category": "QUERY", "preferenceMode": "REQUIRED", "title": "Support query awaiting review", "message": "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.", "emailSubject": "Support query awaiting review", "emailBody": "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.", "pushTitle": "Support query awaiting review", "pushMessage": "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.", "isActive": true},
        {"code": "QUERY_IN_PROGRESS", "type": "QUERY", "category": "QUERY", "preferenceMode": "REQUIRED", "title": "Support query in progress", "message": "Your support query is being reviewed. Sign in to GarunX to check its latest status.", "emailSubject": "Support query in progress", "emailBody": "Your support query is being reviewed. Sign in to GarunX to check its latest status.", "pushTitle": "Support query in progress", "pushMessage": "Your support query is being reviewed. Sign in to GarunX to check its latest status.", "isActive": true},
    ];