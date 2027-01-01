import { isValidNotificationTypeCategory, isValidPreferenceModeForCategory, } from "../constants/notification-policy.js";
import { isCurrentBookingNotification } from "./booking-notification-state.service.js";
import { couponEmailContent, PROMOTION_EMAIL_CODES } from "../utils/promotionEmail.js";
import { supportEmailContent } from "../utils/supportEmail.js";
import { researchEmailTemplate } from "../utils/familyResearchEmail.js";
import { familyTreeEmailContent } from "../utils/familyTreeEmail.js";
import { FINANCIAL_EMAIL_CODES } from "../utils/walletNotificationPolicy.js";
import { isFinancialEmailEligible } from "./wallet-notification-access.service.js";
import { Booking } from "../models/booking.model.js";
import { BOOKING_EMAIL_CODES, isCurrentReminder, receiptParagraphs, } from "../utils/bookingEmail.js";
import { renderEmail } from "../utils/emailLayout.js";
import { Types } from "mongoose";
import { Notification } from "../models/notification.model.js";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { getSocketServer } from "../socket/socket.instance.js";
import { getUserRoom } from "../socket/socket.rooms.js";
import { toNotificationSocketDto } from "../socket/notification.dto.js";
import { mongo } from "mongoose";
import { NotificationTemplateService } from "./notification-template.service.js";
import { EmailService } from "../utils/sendEmail.js";
import { NotificationDeviceService } from "./notification-device.service.js";
import { NotificationPreferenceService } from "./notification-preference.service.js";
import { NotificationQueueService } from "./notification-queue.service.js";
import { escapeRegex } from "../utils/escapeRegex.js";
export class NotificationService {
    static isCategoryEnabled(params) {
        const { category, preferences } = params;
        switch (category) {
            case "BOOKING":
                return preferences.categories.booking;
            case "PAYMENT":
                return preferences.categories.payment;
            case "QUERY":
                return preferences.categories.query;
            case "REVIEW":
                return preferences.categories.review;
            case "PROMOTIONAL":
                return preferences.categories.promotional;
            case "APP_UPDATE":
                return preferences.categories.appUpdate;
            case "NEW_FEATURE":
                return preferences.categories.newFeature;
            case "SYSTEM":
                return false;
        }
    }
    static async emitUnreadCount(userId) {
        const io = getSocketServer();
        if (!io) {
            return;
        }
        const recipientId = typeof userId === "string" ? new Types.ObjectId(userId) : userId;
        const unreadCount = await Notification.countDocuments({
            recipientId,
            isRead: false,
            isDeleted: false,
            showInApp: true,
        });
        io.to(getUserRoom(recipientId.toString())).emit("notification:unread-count", { unreadCount });
    }
    static async createNotification(params) {
        const { recipientId, recipientRole, title, message, type, referenceId, dedupeKey, emailRequested = false, pushRequested = false, templateCode, emailSubject, emailBody, pushTitle, pushMessage, showInApp = true, } = params;
        if (!Types.ObjectId.isValid(recipientId)) {
            throw new Error("Invalid recipient ID");
        }
        if (referenceId && !Types.ObjectId.isValid(referenceId)) {
            throw new Error("Invalid reference ID");
        }
        let notification;
        try {
            notification = await Notification.create({
                recipientId: new Types.ObjectId(recipientId),
                recipientRole,
                title,
                message,
                type,
                showInApp,
                ...(referenceId && { referenceId: new Types.ObjectId(referenceId) }),
                ...(dedupeKey && { dedupeKey }),
                ...(templateCode && {
                    templateCode: templateCode.trim().toUpperCase(),
                }),
                emailDelivery: {
                    status: emailRequested ? "PENDING" : "NOT_REQUESTED",
                    ...(emailSubject && { subject: emailSubject }),
                    ...(emailBody && { body: emailBody }),
                },
                pushDelivery: {
                    status: pushRequested ? "PENDING" : "NOT_REQUESTED",
                    ...(pushTitle && { title: pushTitle }),
                    ...(pushMessage && { message: pushMessage }),
                },
            });
        }
        catch (error) {
            if (dedupeKey && error instanceof mongo.MongoServerError && error.code === 11000) {
                const existingNotification = await Notification.findOne({
                    recipientId: new Types.ObjectId(recipientId),
                    dedupeKey,
                });
                if (existingNotification) {
                    return { notification: existingNotification, created: false };
                }
            }
            throw error;
        }
        const io = getSocketServer();
        if (io && notification.showInApp) {
            try {
                io.to(getUserRoom(notification.recipientId.toString())).emit("notification:new", toNotificationSocketDto(notification));
                await this.emitUnreadCount(notification.recipientId);
            }
            catch (error) {
                console.error("Failed to emit realtime notification:", error);
            }
        }
        return { notification, created: true };
    }
    static async getMyNotifications(params) {
        const { userId, page = 1, limit = 20, isRead, type, searchTerm } = params;
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
        const skip = (safePage - 1) * safeLimit;
        const recipientId = new Types.ObjectId(userId);
        // Mandatory recipient and visibility scope.
        const query = {
            recipientId,
            isDeleted: false,
            showInApp: true,
        };
        // Existing read/unread filter.
        if (typeof isRead === "boolean") {
            query.isRead = isRead;
        }
        // Existing notification type filter.
        if (type) {
            query.type = type;
        }
        // Server-side search.
        const normalizedSearch = searchTerm?.trim();
        if (normalizedSearch) {
            const regex = new RegExp(escapeRegex(normalizedSearch), "i");
            query.$or = [{ title: regex }, { message: regex }, { type: regex }];
        }
        const [notifications, total, unreadCount] = await Promise.all([
            Notification.find(query)
                .sort({
                createdAt: -1,
                _id: -1,
            })
                .skip(skip)
                .limit(safeLimit),
            Notification.countDocuments(query),
            Notification.countDocuments({
                recipientId,
                isRead: false,
                isDeleted: false,
                showInApp: true,
            }),
        ]);
        return {
            notifications,
            pagination: {
                page: safePage,
                limit: safeLimit,
                total,
                totalPages: Math.ceil(total / safeLimit),
            },
            unreadCount,
        };
    }
    static async getUnreadCount(userId) {
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const unreadCount = await Notification.countDocuments({
            recipientId: new Types.ObjectId(userId),
            isRead: false,
            isDeleted: false,
            showInApp: true,
        });
        return { unreadCount };
    }
    static async markAsRead(params) {
        const { notificationId, userId } = params;
        if (!Types.ObjectId.isValid(notificationId)) {
            throw new Error("Invalid notification ID");
        }
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const notification = await Notification.findOneAndUpdate({ _id: notificationId, recipientId: userId, isDeleted: false, showInApp: true }, { $set: { isRead: true, readAt: new Date() } }, { new: true });
        if (!notification) {
            throw new Error("Notification not found");
        }
        const io = getSocketServer();
        if (io && notification.readAt) {
            io.to(getUserRoom(userId)).emit("notification:read", {
                notificationId: notification._id.toString(),
                readAt: notification.readAt.toISOString(),
            });
            await this.emitUnreadCount(notification.recipientId);
        }
        return notification;
    }
    static async markAllAsRead(userId) {
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const readAt = new Date();
        const result = await Notification.updateMany({ recipientId: userId, isRead: false, isDeleted: false, showInApp: true }, { $set: { isRead: true, readAt } });
        const io = getSocketServer();
        if (io && result.modifiedCount > 0) {
            io.to(getUserRoom(userId)).emit("notification:read-all", { readAt: readAt.toISOString() });
            await this.emitUnreadCount(userId);
        }
        return { modifiedCount: result.modifiedCount };
    }
    static async deleteNotification(params) {
        const { notificationId, userId } = params;
        if (!Types.ObjectId.isValid(notificationId)) {
            throw new Error("Invalid notification ID");
        }
        if (!Types.ObjectId.isValid(userId)) {
            throw new Error("Invalid user ID");
        }
        const notification = await Notification.findOneAndUpdate({ _id: notificationId, recipientId: userId, isDeleted: false, showInApp: true }, { $set: { isDeleted: true } }, { new: true });
        if (!notification) {
            throw new Error("Notification not found");
        }
        const io = getSocketServer();
        if (io) {
            io.to(getUserRoom(userId)).emit("notification:deleted", {
                notificationId: notification._id.toString(),
            });
            await this.emitUnreadCount(notification.recipientId);
        }
        return { message: "Notification deleted successfully" };
    }
    static async sendAdminNotification(params) {
        const { title, message, type, audience, referenceId } = params;
        if (referenceId && !Types.ObjectId.isValid(referenceId)) {
            throw new Error("Invalid reference ID");
        }
        // 1. Find active users for selected audience
        const userQuery = { isActive: true };
        if (audience !== "ALL") {
            userQuery.role = audience;
        }
        const users = await User.find(userQuery).select("_id role");
        if (!users.length) {
            throw new Error("No users found for selected audience");
        }
        // 2. Load notification preferences for all recipients
        const userPreferences = await Promise.all(users.map(async (user) => {
            const preferences = await NotificationPreferenceService.getOrCreatePreferences(user._id.toString());
            return { user, preferences };
        }));
        // 3. Prepare notifications
        const notifications = userPreferences
            .filter(({ preferences }) => {
            return ((type === "SYSTEM" || this.isCategoryEnabled({ category: type, preferences })) &&
                (preferences.channels.inApp || preferences.channels.push));
        })
            .map(({ user, preferences }) => {
            const pushEnabled = preferences.channels.push === true;
            const showInApp = preferences.channels.inApp === true;
            return {
                recipientId: user._id,
                recipientRole: user.role,
                title,
                message,
                type,
                showInApp,
                pushDelivery: {
                    status: pushEnabled ? "PENDING" : "NOT_REQUESTED",
                    ...(pushEnabled && { title, message }),
                },
                ...(referenceId && { referenceId: new Types.ObjectId(referenceId) }),
            };
        });
        if (!notifications.length) {
            return { totalRecipients: 0, pushQueued: 0 };
        }
        // 4. Bulk insert notifications
        const result = await Notification.insertMany(notifications);
        const io = getSocketServer();
        let pushQueued = 0;
        // 5. Send realtime notifications + queue device push
        for (const notification of result) {
            // In-app realtime notification
            if (io && notification.showInApp) {
                io.to(getUserRoom(notification.recipientId.toString())).emit("notification:new", toNotificationSocketDto(notification));
                await this.emitUnreadCount(notification.recipientId).catch(() => { });
            }
            // Firebase device push through BullMQ
            if (notification.pushDelivery.status === "PENDING") {
                try {
                    await NotificationQueueService.enqueuePush(notification._id.toString());
                    pushQueued++;
                }
                catch (error) {
                    console.error("[NOTIFICATION] Admin push enqueue failed; recovery will retry");
                    await Notification.updateOne({ _id: notification._id }, {
                        $set: {
                            "pushDelivery.error": "Queue unavailable; recovery pending",
                        },
                    });
                }
            }
        }
        return { totalRecipients: result.length, pushQueued };
    }
    static async createFromTemplate(params) {
        const { recipientId, recipientRole, templateCode, variables = {}, referenceId, dedupeKey, channels = {}, } = params;
        if (referenceId &&
            !(await isCurrentBookingNotification({
                recipientId,
                recipientRole,
                templateCode,
                referenceId,
                ...(dedupeKey && { dedupeKey }),
            }))) {
            return {
                notification: null,
                created: false,
                skipped: true,
                skipReason: "STALE_EVENT",
                delivery: { inApp: false, email: false, push: false },
            };
        }
        // 1. Render notification template
        const fixedEmail = familyTreeEmailContent(templateCode) ??
            supportEmailContent(templateCode) ??
            couponEmailContent(templateCode);
        const rendered = await NotificationTemplateService.renderTemplate({
            templateCode,
            variables,
            includeEmail: channels.email === true && !fixedEmail,
            includePush: channels.push === true,
        });
        const emailSubject = fixedEmail?.title ?? rendered.emailSubject;
        const emailBody = fixedEmail?.paragraphs.join("\n") ?? rendered.emailBody;
        let showInApp = channels.inApp !== false;
        let effectiveEmail = channels.email === true;
        let effectivePush = channels.push === true;
        if (!isValidNotificationTypeCategory(rendered.type, rendered.category) ||
            (PROMOTION_EMAIL_CODES.has(rendered.code) &&
                (rendered.category !== "PROMOTIONAL" || rendered.preferenceMode !== "OPTIONAL")))
            throw new Error("Invalid marketing notification preference policy");
        if (rendered.preferenceMode === "OPTIONAL") {
            const preferences = await NotificationPreferenceService.getOrCreatePreferences(recipientId.toString());
            const categoryEnabled = this.isCategoryEnabled({ category: rendered.category, preferences });
            if (!categoryEnabled) {
                return {
                    notification: null,
                    created: false,
                    skipped: true,
                    skipReason: "CATEGORY_DISABLED",
                    delivery: { inApp: false, email: false, push: false },
                };
            }
            showInApp = showInApp && preferences.channels.inApp;
            effectiveEmail = effectiveEmail && preferences.channels.email;
            effectivePush = effectivePush && preferences.channels.push;
        }
        // Explicit marketing consent is independent of the existing default-enabled categories.
        // Only supported coupon templates may send promotional email; custom marketing templates stay in-app/push.
        if (effectiveEmail &&
            (rendered.category === "PROMOTIONAL" || PROMOTION_EMAIL_CODES.has(rendered.code))) {
            effectiveEmail =
                rendered.category === "PROMOTIONAL" &&
                    rendered.preferenceMode === "OPTIONAL" &&
                    PROMOTION_EMAIL_CODES.has(rendered.code) &&
                    (await (await import("./promotion-email-access.service.js")).hasPromotionalConsent(recipientId.toString()));
        }
        if (!showInApp && !effectiveEmail && !effectivePush) {
            return {
                notification: null,
                created: false,
                skipped: true,
                skipReason: "ALL_CHANNELS_DISABLED",
                delivery: { inApp: false, email: false, push: false },
            };
        }
        // 2. Determine requested delivery channels In-app notification is always created.
        if (effectiveEmail && (!emailSubject || !emailBody)) {
            throw new Error(`Email content is not configured for notification template ${rendered.code}`);
        }
        if (effectivePush && (!rendered.pushTitle || !rendered.pushMessage)) {
            throw new Error(`Push content is not configured for notification template ${rendered.code}`);
        }
        const emailRequested = effectiveEmail;
        const pushRequested = effectivePush;
        // 3. Create in-app notification
        const { notification, created } = await this.createNotification({
            recipientId,
            recipientRole,
            title: rendered.title,
            message: rendered.message,
            type: rendered.type,
            templateCode: rendered.code,
            ...(referenceId && { referenceId }),
            ...(dedupeKey && { dedupeKey }),
            emailRequested,
            showInApp,
            pushRequested,
            ...(emailRequested && { emailSubject, emailBody }),
            ...(pushRequested && { pushTitle: rendered.pushTitle, pushMessage: rendered.pushMessage }),
        });
        // 4. Duplicate notification createNotification() returns created:false when the dedupeKey already exists. Do NOT send email/push again.
        if (!created) {
            // Notification already exists. Normally we don't want duplicate deliveries. But if delivery is still PENDING, the previous attempt may have failed before the BullMQ job was created. Deterministic BullMQ job IDs make re-enqueueing safe while the original job still exists.
            if (notification.emailDelivery.status === "PENDING") {
                await NotificationQueueService.enqueueEmail(notification._id.toString(), notification.emailDelivery.retryGeneration);
            }
            if (notification.pushDelivery.status === "PENDING") {
                await NotificationQueueService.enqueuePush(notification._id.toString(), notification.pushDelivery.retryGeneration);
            }
            return {
                notification,
                created: false,
                skipped: false,
                delivery: {
                    inApp: notification.showInApp,
                    email: notification.emailDelivery.status === "PENDING" ? "QUEUED" : false,
                    push: notification.pushDelivery.status === "PENDING" ? "QUEUED" : false,
                },
            };
        }
        // QUEUE DELIVERY Notification is already persisted. Email and push are now processed asynchronously by BullMQ workers.
        if (emailRequested) {
            await NotificationQueueService.enqueueEmail(notification._id.toString(), notification.emailDelivery.retryGeneration);
        }
        if (pushRequested) {
            await NotificationQueueService.enqueuePush(notification._id.toString(), notification.pushDelivery.retryGeneration);
        }
        return {
            notification,
            created: true,
            delivery: {
                inApp: showInApp,
                email: emailRequested ? "QUEUED" : false,
                push: pushRequested ? "QUEUED" : false,
            },
        };
    }
    static async isDeliveryAllowed(notification, channel) {
        const code = notification.templateCode;
        if (code === "AUTH_ADMIN_APPLICATION_PENDING" || code === "AUTH_COORDINATOR_PENDING_ADMIN") {
            const { notificationAdminHasPermission } = await import("./notification-admin-recipient.service.js");
            if (!(await notificationAdminHasPermission(String(notification.recipientId), code === "AUTH_ADMIN_APPLICATION_PENDING" ? "admin.create" : "coordinator.approve")))
                return false;
        }
        if (["BOOKING_LIFECYCLE", "BOOKING_REVIEW_REQUIRED", "HOMEPAGE_ENQUIRY_CREATED"].includes(code))
            return true;
        if (code) {
            const { NotificationTemplate } = await import("../models/notification-template.model.js");
            const template = await NotificationTemplate.findOne({ code })
                .select("category preferenceMode isActive")
                .lean();
            if (!template?.isActive ||
                !isValidNotificationTypeCategory(notification.type, template.category) ||
                !isValidPreferenceModeForCategory(template.category, template.preferenceMode) ||
                (PROMOTION_EMAIL_CODES.has(code) &&
                    (template.category !== "PROMOTIONAL" || template.preferenceMode !== "OPTIONAL")))
                return false;
            if (channel === "email" &&
                template?.category === "PROMOTIONAL" &&
                !PROMOTION_EMAIL_CODES.has(code))
                return false;
            if (template?.preferenceMode === "REQUIRED" &&
                template.isActive &&
                !["PROMOTIONAL", "APP_UPDATE", "NEW_FEATURE"].includes(template.category))
                return true;
            const prefs = await NotificationPreferenceService.getOrCreatePreferences(String(notification.recipientId));
            return (prefs.channels[channel] &&
                this.isCategoryEnabled({ category: template.category, preferences: prefs }) &&
                (channel !== "email" ||
                    template.category !== "PROMOTIONAL" ||
                    prefs.promotionalEmailConsent === true));
        }
        const prefs = await NotificationPreferenceService.getOrCreatePreferences(String(notification.recipientId));
        // Raw broadcasts have no template category. Their transport type is the category.
        // Raw marketing email has no approved coupon content and is never sent.
        return (prefs.channels[channel] === true &&
            (notification.type === "SYSTEM" ||
                (this.isCategoryEnabled({ category: notification.type, preferences: prefs }) === true &&
                    !(channel === "email" && notification.type === "PROMOTIONAL"))));
    }
    static async deliverEmail(notificationId) {
        if (!Types.ObjectId.isValid(notificationId)) {
            throw new Error("Invalid notification ID");
        }
        const notification = await Notification.findById(notificationId);
        if (!notification) {
            throw new Error("Notification not found");
        }
        // Don't accidentally send an email that was never requested.
        if (notification.emailDelivery.status === "NOT_REQUESTED") {
            return { skipped: true, reason: "EMAIL_NOT_REQUESTED" };
        }
        // Important for idempotency. If BullMQ somehow processes this job again after successful delivery, don't send the email again.
        if (notification.emailDelivery.status === "SENT") {
            return { skipped: true, reason: "EMAIL_ALREADY_SENT" };
        }
        const { subject, body } = notification.emailDelivery;
        if (!subject || !body) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "emailDelivery.status": "FAILED",
                    "emailDelivery.failedAt": new Date(),
                    "emailDelivery.error": "Email content not found",
                },
            });
            // Configuration/data problem. Retrying will not fix it.
            return { skipped: true, reason: "EMAIL_CONTENT_MISSING" };
        }
        const user = await User.findById(notification.recipientId).select("email role isEmailVerified isOtpVerified isActive");
        const code = notification.templateCode ?? "";
        const recipientId = notification.recipientId.toString();
        // Direct admin provisioning skips public OTP/email verification. Allow only its
        // generic self-addressed onboarding notice, never privileged or sensitive mail.
        // A known-unverified/changed address (explicit false) stays blocked.
        const provisionedAdminNotice = code === "AUTH_ADMIN_CREATED" &&
            notification.recipientRole === Role.ADMIN &&
            user?.role === Role.ADMIN &&
            user.isActive &&
            user.isOtpVerified === true &&
            user.isEmailVerified === undefined &&
            notification.dedupeKey === `AUTH_ADMIN_CREATED:${recipientId}:${recipientId}`;
        if (user?.isEmailVerified !== true && !provisionedAdminNotice) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Recipient email is unverified"));
            return { skipped: true, reason: "RECIPIENT_EMAIL_UNVERIFIED" };
        }
        if (!user?.email) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "emailDelivery.status": "FAILED",
                    "emailDelivery.failedAt": new Date(),
                    "emailDelivery.error": "Recipient email not found",
                },
            });
            // Permanent failure. Retrying cannot create an email address for the user.
            return { skipped: true, reason: "RECIPIENT_EMAIL_NOT_FOUND" };
        }
        if (!(await isCurrentBookingNotification(notification))) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Booking message is no longer current"));
            return { skipped: true, reason: "BOOKING_EMAIL_OUTDATED" };
        }
        if (!user ||
            user.role !== notification.recipientRole ||
            (!user.isActive && code !== "AUTH_ACCOUNT_STATUS_CHANGED")) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Recipient is no longer eligible"));
            return { skipped: true, reason: "RECIPIENT_INELIGIBLE" };
        }
        if (!(await this.isDeliveryAllowed(notification, "email"))) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Delivery preference changed"));
            return { skipped: true, reason: "PREFERENCE_CHANGED" };
        }
        const isBookingEmail = BOOKING_EMAIL_CODES.has(code);
        const isFinancialEmail = FINANCIAL_EMAIL_CODES.has(code);
        if (isFinancialEmail &&
            (user.role !== notification.recipientRole ||
                !(await isFinancialEmailEligible(code, notification.referenceId?.toString(), notification.recipientId.toString(), notification.recipientRole)))) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Financial email skipped: recipient or transaction state no longer eligible"));
            return { skipped: true, reason: "FINANCIAL_EMAIL_OUTDATED" };
        }
        const researchEmail = researchEmailTemplate(code);
        if (researchEmail &&
            (user.role !== notification.recipientRole ||
                !(await (await import("./family-research-email-access.service.js")).isResearchEmailEligible(code, notification.referenceId?.toString(), notification.recipientId.toString(), notification.recipientRole, user.email)))) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Research email skipped: recipient or request no longer eligible"));
            return { skipped: true, reason: "RESEARCH_EMAIL_OUTDATED" };
        }
        const familyEmail = familyTreeEmailContent(code);
        if (familyEmail &&
            (user.role !== notification.recipientRole ||
                !(await (await import("./family-tree-notification-access.service.js")).isFamilyTreeEmailEligible(code, notification.referenceId?.toString(), notification.recipientId.toString(), user.email, notification.recipientRole)))) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Family tree email skipped: recipient or request no longer eligible"));
            return { skipped: true, reason: "FAMILY_TREE_EMAIL_OUTDATED" };
        }
        const isSupportEmail = Boolean(supportEmailContent(code));
        const supportEmail = isSupportEmail && user.role === notification.recipientRole
            ? await (await import("./support-email-access.service.js")).authorizedSupportEmail(code, notification.referenceId?.toString(), notification.recipientId.toString(), notification.recipientRole, user.email)
            : null;
        if (isSupportEmail && !supportEmail) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Support email skipped: recipient or record no longer eligible"));
            return { skipped: true, reason: "SUPPORT_EMAIL_OUTDATED" };
        }
        const isPromotion = PROMOTION_EMAIL_CODES.has(code);
        const promotionEmail = isPromotion && user.role === notification.recipientRole
            ? await (await import("./promotion-email-access.service.js")).authorizedPromotionEmail(code, notification.referenceId?.toString(), notification.recipientId.toString(), notification.recipientRole, user.email)
            : null;
        if (isPromotion && !promotionEmail) {
            await this.markEmailDeliveryFailed(notificationId, new Error("Promotional email skipped: consent or coupon no longer eligible"));
            return { skipped: true, reason: "PROMOTION_EMAIL_OUTDATED" };
        }
        const safeEmail = (provisionedAdminNotice
            ? {
                title: "Your GarunX admin account is ready",
                paragraphs: [
                    "An administrator account has been created. Contact your administrator for access instructions. If this was unexpected, ignore this message.",
                ],
            }
            : null) ??
            familyEmail ??
            supportEmail ??
            promotionEmail;
        const paragraphs = safeEmail?.paragraphs ?? body.split(/\r?\n/).filter(Boolean);
        if (isBookingEmail &&
            (code === "BOOKING_CONFIRMED" ||
                code === "COORDINATOR_BOOKING_ASSIGNED" ||
                code.endsWith("_REMINDER"))) {
            // Only select fields needed for the receipt/reminder. Never load beneficiary credentials or gateway secrets.
            const booking = notification.referenceId
                ? await Booking.findOne({ _id: notification.referenceId, isDeleted: false })
                    .select("userId bookingReference status scheduledAt paymentExpiresAt payment.status payment.amountPaid payment.currency payment.paidAt assignment.assignedCoordinatorId")
                    .lean()
                : null;
            const recipientId = notification.recipientId.toString();
            const coordinatorMessage = code.startsWith("COORDINATOR_BOOKING_");
            const ownsBooking = booking &&
                (coordinatorMessage
                    ? notification.recipientRole === Role.COORDINATOR &&
                        booking.assignment?.assignedCoordinatorId?.toString() === recipientId
                    : notification.recipientRole === Role.USER && booking.userId?.toString() === recipientId);
            const expectedTime = Number(notification.dedupeKey?.split(":").at(-1));
            if (!booking ||
                !ownsBooking ||
                (code === "COORDINATOR_BOOKING_ASSIGNED" && booking.status !== "ASSIGNED") ||
                (code.endsWith("_REMINDER") &&
                    !isCurrentReminder(code, booking.status, booking.payment.status, code === "PAYMENT_EXPIRY_REMINDER" ? booking.paymentExpiresAt : booking.scheduledAt, expectedTime))) {
                // Existing FAILED state is reused to show the reason in the admin UI; a manual retry checks freshness again.
                await this.markEmailDeliveryFailed(notificationId, new Error("Booking email skipped: booking no longer eligible or reminder outdated"));
                return { skipped: true, reason: "BOOKING_EMAIL_OUTDATED" };
            }
            if (code === "BOOKING_CONFIRMED")
                paragraphs.push(...receiptParagraphs(booking.bookingReference, booking.payment));
        }
        if (code === "PAYMENT_REFUNDED")
            paragraphs.push("GarunX booking refunds are credited to your GarunX wallet. Sign in to check your wallet history.");
        // Keep status PENDING while BullMQ is attempting/retrying the job.
        await Notification.updateOne({ _id: notification._id }, {
            $set: { "emailDelivery.status": "PENDING" },
            $unset: {
                "emailDelivery.failedAt": "",
                "emailDelivery.error": "",
            },
        });
        // IMPORTANT: Do NOT swallow provider errors here. If sendEmail throws, let it reach the BullMQ worker so BullMQ can retry.
        const result = await EmailService.sendEmail({
            to: user.email,
            subject: safeEmail?.title ?? subject,
            ...(code.startsWith("AUTH_") ||
                isBookingEmail ||
                isFinancialEmail ||
                safeEmail ||
                code === "HOMEPAGE_ENQUIRY_CREATED" ||
                researchEmail
                ? renderEmail({ title: safeEmail?.title ?? subject, paragraphs })
                : { html: body }),
        });
        await Notification.updateOne({ _id: notification._id }, {
            $set: {
                "emailDelivery.status": "SENT",
                "emailDelivery.sentAt": new Date(),
                "emailDelivery.messageId": result.messageId,
            },
            $unset: {
                "emailDelivery.failedAt": "",
                "emailDelivery.error": "",
            },
        });
        return { skipped: false, emailSent: true, messageId: result.messageId };
    }
    static async deliverPush(notificationId) {
        if (!Types.ObjectId.isValid(notificationId)) {
            throw new Error("Invalid notification ID");
        }
        const notification = await Notification.findById(notificationId);
        if (!notification) {
            throw new Error("Notification not found");
        }
        if (notification.isDeleted) {
            await Notification.updateOne({ _id: notification._id, "pushDelivery.status": { $in: ["PENDING", "RETRYING"] } }, { $set: { "pushDelivery.status": "SKIPPED", "pushDelivery.skippedAt": new Date() } });
            return { skipped: true, reason: "NOTIFICATION_DELETED" };
        }
        if (notification.pushDelivery.status === "NOT_REQUESTED") {
            return { skipped: true, reason: "PUSH_NOT_REQUESTED" };
        }
        // Prevent resending an already successful push notification.
        if (["SENT", "PARTIAL", "SKIPPED"].includes(notification.pushDelivery.status)) {
            return { skipped: true, reason: "PUSH_ALREADY_FINALIZED" };
        }
        if (!(await isCurrentBookingNotification(notification))) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "SKIPPED",
                    "pushDelivery.error": "Booking message is no longer current",
                    "pushDelivery.skippedAt": new Date(),
                },
            });
            return { skipped: true, reason: "BOOKING_PUSH_OUTDATED" };
        }
        const user = await User.findById(notification.recipientId).select("role isActive").lean();
        if (!user ||
            !user.isActive ||
            user.role !== notification.recipientRole ||
            !(await this.isDeliveryAllowed(notification, "push"))) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "SKIPPED",
                    "pushDelivery.skippedAt": new Date(),
                    "pushDelivery.error": "Recipient or preference no longer eligible",
                },
            });
            return { skipped: true, reason: "RECIPIENT_OR_PREFERENCE_CHANGED" };
        }
        const code = notification.templateCode ?? "";
        if (familyTreeEmailContent(code) &&
            !(await (await import("./family-tree-notification-access.service.js")).isFamilyTreePushEligible(code, notification.referenceId?.toString(), notification.recipientId.toString(), notification.recipientRole))) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "SKIPPED",
                    "pushDelivery.skippedAt": new Date(),
                    "pushDelivery.error": "Family tree message is no longer current",
                    "pushDelivery.skipReason": "FAMILY_TREE_PUSH_OUTDATED",
                },
            });
            return { skipped: true, reason: "FAMILY_TREE_PUSH_OUTDATED" };
        }
        const { title, message } = notification.pushDelivery;
        if (!title || !message) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "FAILED",
                    "pushDelivery.failedAt": new Date(),
                    "pushDelivery.error": "Push notification content not found",
                },
            });
            return { skipped: true, reason: "PUSH_CONTENT_MISSING" };
        }
        await Notification.updateOne({ _id: notification._id }, {
            $set: { "pushDelivery.status": "PENDING" },
            $unset: {
                "pushDelivery.failedAt": "",
                "pushDelivery.error": "",
            },
        });
        const result = await NotificationDeviceService.sendToUser({
            userId: notification.recipientId.toString(),
            title,
            message,
            data: {
                notificationId: notification._id.toString(),
                type: notification.type,
                ...(notification.referenceId && { referenceId: notification.referenceId.toString() }),
            },
        });
        // No devices means retrying won't help.
        if (result.attempted === 0) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "SKIPPED",
                    "pushDelivery.attemptedCount": 0,
                    "pushDelivery.successCount": 0,
                    "pushDelivery.failureCount": 0,
                    "pushDelivery.skippedAt": new Date(),
                    "pushDelivery.skipReason": "NO_ACTIVE_DEVICES",
                },
                $unset: {
                    "pushDelivery.sentAt": "",
                    "pushDelivery.failedAt": "",
                    "pushDelivery.error": "",
                },
            });
            return { skipped: true, reason: "NO_ACTIVE_DEVICES" };
        }
        // All devices succeeded.
        if (result.successCount > 0 && result.failureCount === 0) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "SENT",
                    "pushDelivery.attemptedCount": result.attempted,
                    "pushDelivery.successCount": result.successCount,
                    "pushDelivery.failureCount": result.failureCount,
                    "pushDelivery.sentAt": new Date(),
                },
                $unset: {
                    "pushDelivery.failedAt": "",
                    "pushDelivery.error": "",
                },
            });
            return {
                status: "SENT",
                attempted: result.attempted,
                successCount: result.successCount,
                failureCount: result.failureCount,
                deactivatedCount: result.deactivatedCount,
            };
        }
        // Some devices succeeded. IMPORTANT: We do NOT automatically retry PARTIAL delivery because successful devices could receive the same push twice.
        if (result.successCount > 0) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "PARTIAL",
                    "pushDelivery.attemptedCount": result.attempted,
                    "pushDelivery.successCount": result.successCount,
                    "pushDelivery.failureCount": result.failureCount,
                    "pushDelivery.sentAt": new Date(),
                },
                $unset: {
                    "pushDelivery.failedAt": "",
                    "pushDelivery.error": "",
                },
            });
            return {
                status: "PARTIAL",
                attempted: result.attempted,
                successCount: result.successCount,
                failureCount: result.failureCount,
                deactivatedCount: result.deactivatedCount,
            };
        }
        // All invalid registrations are permanent failures; do not retry them.
        if (result.deactivatedCount === result.attempted) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "pushDelivery.status": "FAILED",
                    "pushDelivery.attemptedCount": result.attempted,
                    "pushDelivery.successCount": 0,
                    "pushDelivery.failureCount": result.failureCount,
                    "pushDelivery.failedAt": new Date(),
                    "pushDelivery.error": "All device registrations invalid",
                },
            });
            return { status: "FAILED", reason: "INVALID_DEVICE_REGISTRATIONS" };
        }
        // We attempted delivery but EVERY device failed. Save the counts but keep PENDING. Then throw so BullMQ retries.
        await Notification.updateOne({ _id: notification._id }, {
            $set: {
                "pushDelivery.status": "PENDING",
                "pushDelivery.attemptedCount": result.attempted,
                "pushDelivery.successCount": 0,
                "pushDelivery.failureCount": result.failureCount,
                "pushDelivery.error": "Push delivery failed for all active devices",
            },
        });
        throw new Error("Push delivery failed for all active devices");
    }
    static async markEmailDeliveryFailed(notificationId, error) {
        const message = error instanceof Error ? error.message : "";
        const allowed = new Set([
            "Financial email skipped: recipient or transaction state no longer eligible",
            "Research email skipped: recipient or request no longer eligible",
            "Family tree email skipped: recipient or request no longer eligible",
            "Support email skipped: recipient or record no longer eligible",
            "Promotional email skipped: consent or coupon no longer eligible",
            "Booking email skipped: booking no longer eligible or reminder outdated",
            "Booking message is no longer current",
            "Recipient email is unverified",
            "Recipient is no longer eligible",
            "Delivery preference changed",
        ]);
        const code = message.startsWith("Email delivery failed: ")
            ? message.slice("Email delivery failed: ".length)
            : "";
        const errorMessage = allowed.has(message) ||
            [
                "SMTP_CONFIG",
                "SMTP_AUTH",
                "SMTP_NETWORK",
                "SMTP_TEMPORARY",
                "SMTP_REJECTED",
                "SMTP_UNKNOWN",
                "INVALID_INPUT",
                "PROCESSING_FAILED",
                "DELIVERY_BUSY",
                "STALE_OR_INELIGIBLE",
                "ALREADY_ACCEPTED",
                "ACCEPTANCE_UNCERTAIN",
            ].includes(code)
            ? message
            : "Failed to send email";
        await Notification.updateOne({ _id: notificationId, "emailDelivery.status": { $nin: ["SENT", "NOT_REQUESTED"] } }, {
            $set: {
                "emailDelivery.status": "FAILED",
                "emailDelivery.failedAt": new Date(),
                "emailDelivery.error": errorMessage,
            },
        });
    }
    static async markPushDeliveryFailed(notificationId, error) {
        const errorMessage = error instanceof Error && error.message === "Push delivery failed for all active devices"
            ? error.message
            : "Failed to send push notification";
        await Notification.updateOne({
            _id: notificationId,
            isDeleted: false,
            "pushDelivery.status": { $in: ["PENDING", "RETRYING"] },
        }, {
            $set: {
                "pushDelivery.status": "FAILED",
                "pushDelivery.failedAt": new Date(),
                "pushDelivery.error": errorMessage,
            },
        });
    }
    static async retryEmail(notificationId) {
        if (!Types.ObjectId.isValid(notificationId)) {
            throw new Error("Invalid notification ID");
        }
        // Atomic claim. Only ONE retry request can change FAILED -> RETRYING.
        const notification = await Notification.findOneAndUpdate({ _id: notificationId, isDeleted: false, "emailDelivery.status": "FAILED" }, {
            $set: { "emailDelivery.status": "RETRYING" },
            $inc: { "emailDelivery.retryGeneration": 1 },
            $unset: {
                "emailDelivery.failedAt": "",
                "emailDelivery.error": "",
            },
        }, { new: true });
        if (!notification) {
            throw new Error("Notification email is not available for retry");
        }
        if (!notification.emailDelivery.subject || !notification.emailDelivery.body) {
            await Notification.updateOne({ _id: notification._id }, {
                $set: {
                    "emailDelivery.status": "FAILED",
                    "emailDelivery.error": "Email content not found",
                },
            });
            throw new Error("Email content not found for this notification");
        }
        try {
            await NotificationQueueService.enqueueEmailRetry(notification._id.toString(), notification.emailDelivery.retryGeneration);
            return { queued: true, notificationId: notification._id };
        }
        catch (error) {
            // Redis failed. Restore the retryable state.
            await Notification.updateOne({ _id: notification._id, "emailDelivery.status": "RETRYING" }, {
                $set: {
                    "emailDelivery.error": "Queue unavailable; recovery pending",
                },
            });
            return { queued: false, recoveryPending: true, notificationId: notification._id };
        }
    }
    static async retryPush(notificationId) {
        if (!Types.ObjectId.isValid(notificationId)) {
            throw new Error("Invalid notification ID");
        }
        // Partial delivery cannot be retried safely without per-device receipts.
        const notification = await Notification.findOneAndUpdate({
            _id: notificationId,
            isDeleted: false,
            "pushDelivery.status": "FAILED",
            "pushDelivery.title": { $exists: true, $nin: [null, ""] },
            "pushDelivery.message": { $exists: true, $nin: [null, ""] },
        }, {
            $set: { "pushDelivery.status": "RETRYING" },
            $inc: { "pushDelivery.retryGeneration": 1 },
            $unset: { "pushDelivery.failedAt": "", "pushDelivery.error": "" },
        }, { new: true });
        if (!notification) {
            throw new Error("Only failed push notifications with valid content can be retried");
        }
        try {
            await NotificationQueueService.enqueuePushRetry(notification._id.toString(), notification.pushDelivery.retryGeneration);
            return { queued: true, notificationId: notification._id };
        }
        catch {
            await Notification.updateOne({ _id: notification._id, "pushDelivery.status": "RETRYING" }, {
                $set: {
                    "pushDelivery.error": "Queue unavailable; recovery pending",
                },
            });
            return { queued: false, recoveryPending: true, notificationId: notification._id };
        }
    }
}
//# sourceMappingURL=notification.service.js.map