import { OutboxEvent } from "../models/outbox-event.model.js";
import { Notification } from "../models/notification.model.js";
import { notificationEmailQueue } from "../queues/notification-email.queue.js";
import { notificationPushQueue } from "../queues/notification-push.queue.js";
import { notificationChatPushQueue } from "../queues/notification-chat-push.queue.js";
import { auditNotificationTemplates, seedMissingNotificationTemplates, } from "../services/notification-template-catalogue.service.js";
import { auditAdmin } from "../middleware/admin-audit.js";
import { getEmailLogs, getEmailHealth, getEmailFailures, verifyEmailSMTP, retryExternalEmail, } from "../controllers/email-monitoring.controller.js";
import { EMAIL_LOG_STATUSES, EMAIL_LOG_KINDS } from "../utils/emailAuditPolicy.js";
import { queueCouponPromotion } from "../controllers/promotion-campaign.controller.js";
import { Router } from "express";
import { body, param, query } from "express-validator";
import { getMyNotifications, getUnreadCount, markAsRead, markAllAsRead, deleteNotification, sendAdminNotification, retryNotificationEmail, retryNotificationPush, } from "../controllers/notification.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
import { NOTIFICATION_TYPES } from "../models/notification.model.js";
import { createNotificationTemplate, getNotificationTemplateById, getNotificationTemplates, updateNotificationTemplate, } from "../controllers/notification-template.controller.js";
import { DEVICE_PLATFORMS } from "../models/notification-device.model.js";
import { registerNotificationDevice, unregisterNotificationDevice, } from "../controllers/notification-device.controller.js";
import { getMyNotificationPreferences, updateMyNotificationPreferences, } from "../controllers/notification-preference.controller.js";
import { NOTIFICATION_CATEGORIES, NOTIFICATION_PREFERENCE_MODES, } from "../models/notification-template.model.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";
const router = Router();
const getMyNotificationsValidation = [
    query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer").toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    optionalSearchValidation("searchTerm", 200),
    query("isRead").optional().isBoolean().withMessage("isRead must be a boolean"),
    query("type").optional().isIn(NOTIFICATION_TYPES).withMessage("Invalid notification type"),
    validate,
];
const notificationIdValidation = [
    param("id").isMongoId().withMessage("Invalid notification ID"),
    validate,
];
const sendAdminNotificationValidation = [
    body("title")
        .exists({ checkFalsy: true })
        .withMessage("Title is required")
        .isString()
        .withMessage("Title must be a string")
        .trim()
        .isLength({ max: 200 })
        .withMessage("Title cannot exceed 200 characters"),
    body("message")
        .exists({ checkFalsy: true })
        .withMessage("Message is required")
        .isString()
        .withMessage("Message must be a string")
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Message cannot exceed 2000 characters"),
    body("type")
        .exists({ checkFalsy: true })
        .withMessage("Notification type is required")
        .isIn(NOTIFICATION_TYPES)
        .withMessage("Invalid notification type"),
    body("audience")
        .exists({ checkFalsy: true })
        .withMessage("Audience is required")
        .isIn(["ALL", ...Object.values(Role)])
        .withMessage("Invalid notification audience"),
    body("referenceId").optional().isMongoId().withMessage("Invalid reference ID"),
    validate,
];
const createNotificationTemplateValidation = [
    body("code")
        .exists({ checkFalsy: true })
        .withMessage("Template code is required")
        .isString()
        .withMessage("Template code must be a string")
        .trim()
        .isLength({ max: 100 })
        .withMessage("Template code cannot exceed 100 characters"),
    body("type")
        .exists({ checkFalsy: true })
        .withMessage("Notification type is required")
        .isIn(NOTIFICATION_TYPES)
        .withMessage("Invalid notification type"),
    body("category")
        .exists({ checkFalsy: true })
        .withMessage("Notification category is required")
        .isIn(NOTIFICATION_CATEGORIES)
        .withMessage("Invalid notification category"),
    body("preferenceMode")
        .optional()
        .isIn(NOTIFICATION_PREFERENCE_MODES)
        .withMessage("Invalid notification preference mode"),
    body("title")
        .exists({ checkFalsy: true })
        .withMessage("Title is required")
        .isString()
        .withMessage("Title must be a string")
        .trim()
        .isLength({ max: 200 })
        .withMessage("Title cannot exceed 200 characters"),
    body("message")
        .exists({ checkFalsy: true })
        .withMessage("Message is required")
        .isString()
        .withMessage("Message must be a string")
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Message cannot exceed 2000 characters"),
    body("emailSubject")
        .optional()
        .isString()
        .withMessage("Email subject must be a string")
        .trim()
        .isLength({ max: 200 })
        .withMessage("Email subject cannot exceed 200 characters"),
    body("emailBody").optional().isString().withMessage("Email body must be a string"),
    body("pushTitle")
        .optional()
        .isString()
        .withMessage("Push title must be a string")
        .trim()
        .isLength({ max: 200 })
        .withMessage("Push title cannot exceed 200 characters"),
    body("pushMessage")
        .optional()
        .isString()
        .withMessage("Push message must be a string")
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Push message cannot exceed 2000 characters"),
    body("isActive").optional().isBoolean().withMessage("isActive must be a boolean"),
    validate,
];
const updateNotificationTemplateValidation = [
    param("id").isMongoId().withMessage("Invalid notification template ID"),
    body().custom((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("Request body must be an object");
        }
        const allowedFields = [
            "code",
            "type",
            "category",
            "preferenceMode",
            "title",
            "message",
            "emailSubject",
            "emailBody",
            "pushTitle",
            "pushMessage",
            "isActive",
        ];
        const suppliedFields = Object.keys(value);
        if (suppliedFields.length === 0) {
            throw new Error("At least one update field is required");
        }
        const invalidFields = suppliedFields.filter((field) => !allowedFields.includes(field));
        if (invalidFields.length > 0) {
            throw new Error(`Invalid update fields: ${invalidFields.join(", ")}`);
        }
        return true;
    }),
    body("code")
        .optional()
        .isString()
        .withMessage("Template code must be a string")
        .trim()
        .notEmpty()
        .withMessage("Template code cannot be empty")
        .isLength({ max: 100 })
        .withMessage("Template code cannot exceed 100 characters"),
    body("type").optional().isIn(NOTIFICATION_TYPES).withMessage("Invalid notification type"),
    body("category")
        .optional()
        .isIn(NOTIFICATION_CATEGORIES)
        .withMessage("Invalid notification category"),
    body("preferenceMode")
        .optional()
        .isIn(NOTIFICATION_PREFERENCE_MODES)
        .withMessage("Invalid notification preference mode"),
    body("title")
        .optional()
        .isString()
        .withMessage("Title must be a string")
        .trim()
        .notEmpty()
        .withMessage("Title cannot be empty")
        .isLength({ max: 200 })
        .withMessage("Title cannot exceed 200 characters"),
    body("message")
        .optional()
        .isString()
        .withMessage("Message must be a string")
        .trim()
        .notEmpty()
        .withMessage("Message cannot be empty")
        .isLength({ max: 2000 })
        .withMessage("Message cannot exceed 2000 characters"),
    body("emailSubject")
        .optional()
        .isString()
        .withMessage("Email subject must be a string")
        .trim()
        .isLength({ max: 200 })
        .withMessage("Email subject cannot exceed 200 characters"),
    body("emailBody").optional().isString().withMessage("Email body must be a string"),
    body("pushTitle")
        .optional()
        .isString()
        .withMessage("Push title must be a string")
        .trim()
        .isLength({ max: 200 })
        .withMessage("Push title cannot exceed 200 characters"),
    body("pushMessage")
        .optional()
        .isString()
        .withMessage("Push message must be a string")
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Push message cannot exceed 2000 characters"),
    body("isActive").optional().isBoolean().withMessage("isActive must be a boolean"),
    validate,
];
const notificationTemplateIdValidation = [
    param("id").isMongoId().withMessage("Invalid notification template ID"),
    validate,
];
const getNotificationTemplatesValidation = [
    query("page").optional().isInt({ min: 1 }).withMessage("Page must be a positive integer").toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    query("type").optional().isIn(NOTIFICATION_TYPES).withMessage("Invalid notification type"),
    query("category")
        .optional()
        .isIn(NOTIFICATION_CATEGORIES)
        .withMessage("Invalid notification category"),
    query("isActive").optional().isBoolean().withMessage("isActive must be a boolean"),
    validate,
];
const registerNotificationDeviceValidation = [
    body("token")
        .exists({ checkFalsy: true })
        .withMessage("FCM token is required")
        .isString()
        .withMessage("FCM token must be a string")
        .trim(),
    body("platform")
        .exists({ checkFalsy: true })
        .withMessage("Platform is required")
        .isIn(DEVICE_PLATFORMS)
        .withMessage("Invalid device platform"),
    body("deviceId")
        .optional()
        .isString()
        .withMessage("Device ID must be a string")
        .trim()
        .isLength({ max: 255 })
        .withMessage("Device ID cannot exceed 255 characters"),
    validate,
];
const unregisterNotificationDeviceValidation = [
    body("token")
        .exists({ checkFalsy: true })
        .withMessage("FCM token is required")
        .isString()
        .withMessage("FCM token must be a string")
        .trim(),
    validate,
];
const updateNotificationPreferencesValidation = [
    body("categories").custom((categories) => {
        if (!categories) {
            return true;
        }
        const allowedFields = [
            "booking",
            "payment",
            "query",
            "review",
            "promotional",
            "appUpdate",
            "newFeature",
        ];
        const invalidFields = Object.keys(categories).filter((field) => !allowedFields.includes(field));
        if (invalidFields.length > 0) {
            throw new Error(`Invalid category fields: ${invalidFields.join(", ")}`);
        }
        return true;
    }),
    body("channels").custom((channels) => {
        if (!channels) {
            return true;
        }
        const allowedFields = ["inApp", "email", "push"];
        const invalidFields = Object.keys(channels).filter((field) => !allowedFields.includes(field));
        if (invalidFields.length > 0) {
            throw new Error(`Invalid channel fields: ${invalidFields.join(", ")}`);
        }
        return true;
    }),
    body("promotionalEmailConsent")
        .optional()
        .custom((value) => typeof value === "boolean")
        .withMessage("promotionalEmailConsent must be a boolean"),
    body("categories").optional().isObject().withMessage("categories must be an object"),
    body("categories.booking")
        .optional()
        .isBoolean()
        .withMessage("categories.booking must be a boolean"),
    body("categories.payment")
        .optional()
        .isBoolean()
        .withMessage("categories.payment must be a boolean"),
    body("categories.query").optional().isBoolean().withMessage("categories.query must be a boolean"),
    body("categories.review")
        .optional()
        .isBoolean()
        .withMessage("categories.review must be a boolean"),
    body("categories.promotional")
        .optional()
        .isBoolean()
        .withMessage("categories.promotional must be a boolean"),
    body("categories.appUpdate")
        .optional()
        .isBoolean()
        .withMessage("categories.appUpdate must be a boolean"),
    body("categories.newFeature")
        .optional()
        .isBoolean()
        .withMessage("categories.newFeature must be a boolean"),
    body("channels").optional().isObject().withMessage("channels must be an object"),
    body("channels.inApp").optional().isBoolean().withMessage("channels.inApp must be a boolean"),
    body("channels.email").optional().isBoolean().withMessage("channels.email must be a boolean"),
    body("channels.push").optional().isBoolean().withMessage("channels.push must be a boolean"),
    body().custom((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("Request body must be an object");
        }
        const allowedFields = ["categories", "channels", "promotionalEmailConsent"];
        const suppliedFields = Object.keys(value);
        if (suppliedFields.length === 0) {
            throw new Error("At least one notification preference is required");
        }
        const invalidFields = suppliedFields.filter((field) => !allowedFields.includes(field));
        if (invalidFields.length > 0) {
            throw new Error(`Invalid fields: ${invalidFields.join(", ")}`);
        }
        return true;
    }),
    validate,
];
// User Routes
// Notification list
router.get("/", authenticate, getMyNotificationsValidation, getMyNotifications);
// Unread count
router.get("/unread-count", authenticate, getUnreadCount);
// Preferences
router.get("/preferences", authenticate, getMyNotificationPreferences);
router.patch("/preferences", authenticate, updateNotificationPreferencesValidation, updateMyNotificationPreferences);
// Devices
router.post("/devices", authenticate, registerNotificationDeviceValidation, registerNotificationDevice);
router.delete("/devices", authenticate, unregisterNotificationDeviceValidation, unregisterNotificationDevice);
// Read all
router.patch("/read-all", authenticate, markAllAsRead);
//  Admin Routes - Static / Collection
router.post("/admin/coupon-email", authenticate, auditAdmin("admin.notification.queue_coupon_promotion", "notification"), authorizeRoles(Role.ADMIN), requirePermission("notifications.send"), body("couponId").isMongoId().withMessage("Invalid coupon ID"), body("recipientIds").isArray({ min: 1, max: 100 }).withMessage("Select 1 to 100 customer IDs"), body("recipientIds.*").isMongoId().withMessage("Invalid customer ID"), validate, queueCouponPromotion);
router.post("/admin/send", authenticate, auditAdmin("admin.notification.send_admin_notification", "notification"), authorizeRoles(Role.ADMIN), requirePermission("notifications.send"), sendAdminNotificationValidation, sendAdminNotification);
router.post("/admin/templates", authenticate, auditAdmin("admin.notification.create_notification_template", "notification"), authorizeRoles(Role.ADMIN), requirePermission("notifications.manage_templates"), createNotificationTemplateValidation, createNotificationTemplate);
router.get("/admin/templates", authenticate, authorizeRoles(Role.ADMIN), requirePermission("notifications.manage_templates"), getNotificationTemplatesValidation, getNotificationTemplates);
// Shared authentication for administrative email monitoring.
// Each endpoint defines its own RBAC capabilities.
const emailMonitorAccess = [authenticate, authorizeRoles(Role.ADMIN)];
const emailMonitorPagination = [
    query("page")
        .optional()
        .isString()
        .bail()
        .isInt({
        min: 1,
        max: 10000,
    })
        .toInt(),
    query("limit")
        .optional()
        .isString()
        .bail()
        .isInt({
        min: 1,
        max: 100,
    })
        .toInt(),
];
const emailMonitorSearchValidation = [optionalSearchValidation("searchTerm", 100)];
router.get("/admin/email-logs", ...emailMonitorAccess, requirePermission("notifications.email_logs_read"), ...emailMonitorPagination, ...emailMonitorSearchValidation, query("days")
    .optional()
    .isString()
    .bail()
    .isInt({
    min: 1,
    max: 180,
})
    .toInt(), query("status")
    .optional()
    .isString()
    .isIn([...EMAIL_LOG_STATUSES]), query("kind")
    .optional()
    .isString()
    .isIn([...EMAIL_LOG_KINDS]), query("notificationId").optional().isString().bail().isMongoId(), query("templateCode")
    .optional()
    .isString()
    .matches(/^[A-Z0-9_]{1,100}$/), validate, getEmailLogs);
router.get("/admin/email-failures", ...emailMonitorAccess, requirePermission("notifications.email_logs_read"), ...emailMonitorPagination, ...emailMonitorSearchValidation, validate, getEmailFailures);
router.get("/admin/email-health", ...emailMonitorAccess, requirePermission("notifications.email_health_read"), getEmailHealth);
router.post("/admin/email-logs/:id/retry", ...emailMonitorAccess, requirePermission("notifications.email_logs_read"), requirePermission("notifications.email_retry"), auditAdmin("admin.notification.retry_external_email", "notification", "id"), notificationIdValidation, retryExternalEmail);
router.post("/admin/email-health/verify", ...emailMonitorAccess, requirePermission("notifications.email_health_read"), requirePermission("notifications.email_health_verify"), auditAdmin("admin.notification.verify_email_smtp", "notification"), verifyEmailSMTP);
// Phase 6C diagnostics expose counts and safe identifiers, never message bodies, tokens or outbox payloads.
router.get("/admin/delivery-health", ...emailMonitorAccess, requirePermission("notifications.email_health_read"), async (_req, res, next) => {
    try {
        const states = ["waiting", "active", "delayed", "failed", "completed"];
        const [email, push, chat, persisted, outbox] = await Promise.all([
            notificationEmailQueue.getJobCounts(...states),
            notificationPushQueue.getJobCounts(...states),
            notificationChatPushQueue.getJobCounts(...states),
            Notification.aggregate([
                {
                    $group: {
                        _id: { email: "$emailDelivery.status", push: "$pushDelivery.status" },
                        count: { $sum: 1 },
                    },
                },
            ]),
            OutboxEvent.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
        ]);
        res
            .set("Cache-Control", "no-store")
            .json({ success: true, data: { email, push, chat, persisted, outbox } });
    }
    catch (error) {
        next(error);
    }
});
router.get("/admin/outbox/dead-letter", ...emailMonitorAccess, requirePermission("notifications.email_logs_read"), ...emailMonitorPagination, validate, async (req, res, next) => {
    try {
        const page = Number(req.query.page ?? 1), limit = Number(req.query.limit ?? 20);
        const filter = { status: "DEAD_LETTER" };
        const [items, total] = await Promise.all([
            OutboxEvent.find(filter)
                .select("_id eventType aggregateType aggregateId status attempts error lastAttemptAt createdAt updatedAt")
                .sort({ updatedAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            OutboxEvent.countDocuments(filter),
        ]);
        res
            .set("Cache-Control", "no-store")
            .json({ success: true, data: { items, total, page, limit } });
    }
    catch (error) {
        next(error);
    }
});
router.post("/admin/outbox/:id/retry", ...emailMonitorAccess, 
// An event can fan out across several channels; require both retry permissions.
requirePermission("notifications.email_retry"), requirePermission("notifications.push_retry"), auditAdmin("admin.notification.retry_dead_letter", "notification", "id"), notificationIdValidation, body("confirm")
    .custom((value) => value === true)
    .withMessage("Explicit confirmation required (confirm=true)"), validate, async (req, res, next) => {
    try {
        const id = req.params.id;
        if (typeof id !== "string")
            return void res.status(400).json({ success: false, message: "Invalid event ID" });
        const result = await OutboxEvent.findOneAndUpdate({ _id: id, status: "DEAD_LETTER" }, {
            $set: { status: "PENDING", attempts: 0 },
            $unset: { error: "", nextRetryAt: "", lockedAt: "", lockedBy: "" },
        }, { new: true })
            .select("_id eventType status attempts")
            .lean();
        if (!result)
            return void res.status(409).json({ success: false, message: "Event is not dead-lettered" });
        res.json({ success: true, data: result });
    }
    catch (error) {
        next(error);
    }
});
router.get("/admin/template-audit", ...emailMonitorAccess, requirePermission("notifications.manage_templates"), async (_req, res, next) => {
    try {
        res
            .set("Cache-Control", "no-store")
            .json({ success: true, data: await auditNotificationTemplates() });
    }
    catch (error) {
        next(error);
    }
});
router.post("/admin/template-audit/seed-missing", ...emailMonitorAccess, requirePermission("notifications.manage_templates"), auditAdmin("admin.notification.seed_missing_templates", "notification"), async (_req, res, next) => {
    try {
        res.json({ success: true, data: await seedMissingNotificationTemplates() });
    }
    catch (error) {
        next(error);
    }
});
// Admin Routes - Specific Notification Actions
router.post("/admin/:id/retry-push", authenticate, auditAdmin("admin.notification.retry_notification_push", "notification", "id"), authorizeRoles(Role.ADMIN), requirePermission("notifications.push_retry"), notificationIdValidation, retryNotificationPush);
router.post("/admin/:id/retry-email", authenticate, auditAdmin("admin.notification.retry_notification_email", "notification", "id"), authorizeRoles(Role.ADMIN), requirePermission("notifications.email_retry"), notificationIdValidation, retryNotificationEmail);
// Admin Routes - Template Detail / Update
router.get("/admin/templates/:id", authenticate, authorizeRoles(Role.ADMIN), requirePermission("notifications.manage_templates"), notificationTemplateIdValidation, getNotificationTemplateById);
router.patch("/admin/templates/:id", authenticate, auditAdmin("admin.notification.update_notification_template", "notification", "id"), authorizeRoles(Role.ADMIN), requirePermission("notifications.manage_templates"), updateNotificationTemplateValidation, updateNotificationTemplate);
// User Routes - Generic Notification ID
// Keep dynamic user notification routes at the bottom.
router.patch("/:id/read", authenticate, notificationIdValidation, markAsRead);
router.delete("/:id", authenticate, notificationIdValidation, deleteNotification);
export default router;
//# sourceMappingURL=notification.routes.js.map