import type { NotificationCategory, NotificationPreferenceMode } from "../models/notification-template.model.js";
import type { NotificationType } from "../models/notification.model.js";

interface WalletNotificationTemplateSeed { code: string; type: NotificationType; category: NotificationCategory; preferenceMode: NotificationPreferenceMode; title: string; message: string; emailSubject: string; emailBody: string; pushTitle: string; pushMessage: string; isActive: boolean; }

export const WALLET_NOTIFICATION_TEMPLATES: WalletNotificationTemplateSeed[] = [
    {
        "code": "WALLET_COORDINATOR_EARNING",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Coordinator earning credited",
        "message": "An earning of {{amount}} has been credited to your GarunX wallet for a completed booking. Transaction: {{transactionReference}}.",
        "emailSubject": "Coordinator earning credited",
        "emailBody": "An earning of {{amount}} has been credited to your GarunX wallet for a completed booking. Transaction: {{transactionReference}}.",
        "pushTitle": "Coordinator earning credited",
        "pushMessage": "An earning of {{amount}} has been credited to your GarunX wallet for a completed booking. Transaction: {{transactionReference}}.",
        "isActive": true
    },
    {
        "code": "WALLET_ADMIN_CREDIT",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Wallet credit recorded",
        "message": "An adjustment of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}. Check your wallet history for details.",
        "emailSubject": "Wallet credit recorded",
        "emailBody": "An adjustment of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}. Check your wallet history for details.",
        "pushTitle": "Wallet credit recorded",
        "pushMessage": "An adjustment of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}. Check your wallet history for details.",
        "isActive": true
    },
    {
        "code": "WALLET_ADMIN_DEBIT",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Wallet debit recorded",
        "message": "An adjustment of {{amount}} has been deducted from your GarunX wallet. Transaction: {{transactionReference}}. If unexpected, contact GarunX support.",
        "emailSubject": "Wallet debit recorded",
        "emailBody": "An adjustment of {{amount}} has been deducted from your GarunX wallet. Transaction: {{transactionReference}}. If unexpected, contact GarunX support.",
        "pushTitle": "Wallet debit recorded",
        "pushMessage": "An adjustment of {{amount}} has been deducted from your GarunX wallet. Transaction: {{transactionReference}}. If unexpected, contact GarunX support.",
        "isActive": true
    },
    {
        "code": "WALLET_FAMILY_RESEARCH_REFUND",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Family research refund credited",
        "message": "Your family research refund of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}.",
        "emailSubject": "Family research refund credited",
        "emailBody": "Your family research refund of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}.",
        "pushTitle": "Family research refund credited",
        "pushMessage": "Your family research refund of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}.",
        "isActive": true
    },
    {
        "code": "WALLET_WITHDRAWAL_REVERSAL",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Wallet reversal credited",
        "message": "A withdrawal reversal of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}.",
        "emailSubject": "Wallet reversal credited",
        "emailBody": "A withdrawal reversal of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}.",
        "pushTitle": "Wallet reversal credited",
        "pushMessage": "A withdrawal reversal of {{amount}} has been credited to your GarunX wallet. Transaction: {{transactionReference}}.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_REQUESTED",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal request received",
        "message": "Your withdrawal request for {{amount}} has been received. The amount is reserved in your wallet while the request is reviewed. Request: {{withdrawalReference}}.",
        "emailSubject": "Withdrawal request received",
        "emailBody": "Your withdrawal request for {{amount}} has been received. The amount is reserved in your wallet while the request is reviewed. Request: {{withdrawalReference}}.",
        "pushTitle": "Withdrawal request received",
        "pushMessage": "Your withdrawal request for {{amount}} has been received. The amount is reserved in your wallet while the request is reviewed. Request: {{withdrawalReference}}.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_APPROVED",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal approved",
        "message": "Your withdrawal of {{amount}} has been approved. It has not been marked paid yet. Request: {{withdrawalReference}}.",
        "emailSubject": "Withdrawal approved",
        "emailBody": "Your withdrawal of {{amount}} has been approved. It has not been marked paid yet. Request: {{withdrawalReference}}.",
        "pushTitle": "Withdrawal approved",
        "pushMessage": "Your withdrawal of {{amount}} has been approved. It has not been marked paid yet. Request: {{withdrawalReference}}.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_PROCESSING",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal processing",
        "message": "Your withdrawal of {{amount}} is being processed. This is not a payment confirmation. Request: {{withdrawalReference}}.",
        "emailSubject": "Withdrawal processing",
        "emailBody": "Your withdrawal of {{amount}} is being processed. This is not a payment confirmation. Request: {{withdrawalReference}}.",
        "pushTitle": "Withdrawal processing",
        "pushMessage": "Your withdrawal of {{amount}} is being processed. This is not a payment confirmation. Request: {{withdrawalReference}}.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_PAID",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal marked paid",
        "message": "Your withdrawal of {{amount}} has been marked paid by GarunX. Request: {{withdrawalReference}}. Check your account for the transfer reference. Bank posting times may vary.",
        "emailSubject": "Withdrawal marked paid",
        "emailBody": "Your withdrawal of {{amount}} has been marked paid by GarunX. Request: {{withdrawalReference}}. Check your account for the transfer reference. Bank posting times may vary.",
        "pushTitle": "Withdrawal marked paid",
        "pushMessage": "Your withdrawal of {{amount}} has been marked paid by GarunX. Request: {{withdrawalReference}}. Check your account for the transfer reference. Bank posting times may vary.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_REJECTED",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal not approved",
        "message": "Your withdrawal of {{amount}} was rejected. The reserved amount was released back to your available wallet balance. Request: {{withdrawalReference}}. Sign in to see the reason.",
        "emailSubject": "Withdrawal not approved",
        "emailBody": "Your withdrawal of {{amount}} was rejected. The reserved amount was released back to your available wallet balance. Request: {{withdrawalReference}}. Sign in to see the reason.",
        "pushTitle": "Withdrawal not approved",
        "pushMessage": "Your withdrawal of {{amount}} was rejected. The reserved amount was released back to your available wallet balance. Request: {{withdrawalReference}}. Sign in to see the reason.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_CANCELLED",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal cancelled",
        "message": "Your withdrawal of {{amount}} was cancelled. The reserved amount was released back to your available wallet balance. Request: {{withdrawalReference}}.",
        "emailSubject": "Withdrawal cancelled",
        "emailBody": "Your withdrawal of {{amount}} was cancelled. The reserved amount was released back to your available wallet balance. Request: {{withdrawalReference}}.",
        "pushTitle": "Withdrawal cancelled",
        "pushMessage": "Your withdrawal of {{amount}} was cancelled. The reserved amount was released back to your available wallet balance. Request: {{withdrawalReference}}.",
        "isActive": true
    },
    {
        "code": "WITHDRAWAL_PENDING_ADMIN",
        "type": "PAYMENT",
        "category": "PAYMENT",
        "preferenceMode": "REQUIRED",
        "title": "Withdrawal awaiting approval",
        "message": "A withdrawal request requires review. Request: {{withdrawalReference}}. Sign in to the authorized admin dashboard to review it.",
        "emailSubject": "Withdrawal awaiting approval",
        "emailBody": "A withdrawal request requires review. Request: {{withdrawalReference}}. Sign in to the authorized admin dashboard to review it.",
        "pushTitle": "Withdrawal awaiting approval",
        "pushMessage": "A withdrawal request requires review. Request: {{withdrawalReference}}. Sign in to the authorized admin dashboard to review it.",
        "isActive": true
    }
];
