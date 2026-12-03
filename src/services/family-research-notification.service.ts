import { User } from "../models/user.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { NotificationService } from "./notification.service.js";
import { RbacService } from "./rbac.service.js";
import { Role } from "../types/rbac.js";

type FamilyResearchNotificationEvent = "PAYMENT_SUCCESS" | "COMPLETED" | "CANCELLED" | "REFUND_REQUESTED" | "REFUNDED" | "REFUND_FAILED" | "CUSTOMER_REFUND_REQUESTED";

interface PopulatedPermission {
    key: string;
    isActive: boolean;
}

interface PopulatedRbacRole {
    key: string;
    isActive: boolean;
    isSystem: boolean;
    permissions: PopulatedPermission[];
}

interface ResearchNotificationParams {
    requestId: string;
    event: FamilyResearchNotificationEvent;
    title: string;
    message: string;
}

export class FamilyResearchNotificationService {
    // Generate recipient-specific deduplication key

    private static generateDedupeKey(requestId: string, event: FamilyResearchNotificationEvent, recipientId: string): string {
        return `FAMILY_RESEARCH:${requestId}:${event}:${recipientId}`;
    }

    // Check admin permission
    private static async hasAdminPermission(adminId: string, requiredPermission: string): Promise<boolean> {
        const user = await RbacService.getUserAccess(adminId);
        if (!user || user.role !== Role.ADMIN) {
            return false;
        }

        const roles = user.rbacRoles as unknown as PopulatedRbacRole[];

        if (!Array.isArray(roles)) {
            return false;
        }

        // Existing SUPER_ADMIN bypass.
        const isSuperAdmin = roles.some((role) => role.isActive && role.isSystem && role.key === "SUPER_ADMIN",);
        if (isSuperAdmin) {
            return true;
        }

        return roles.some((role) => role.isActive && Array.isArray(role.permissions) && role.permissions.some((permission) => permission.isActive && permission.key === requiredPermission,),);
    }

    // Notify customer
    private static async notifyCustomer(params: ResearchNotificationParams & { customerId: string; },) {
        const { customerId, requestId, event, title, message, } = params;

        return NotificationService.createNotification({
            recipientId: customerId,
            recipientRole: Role.USER,
            title,
            message,
            type: "SYSTEM",
            referenceId: requestId,
            dedupeKey: this.generateDedupeKey(requestId, event, customerId,),
            showInApp: true,
        });
    }

    // Notify authorized active admins
    private static async notifyAdmins(params: ResearchNotificationParams & { requiredPermission: string; },) {
        const { requestId, event, title, message, requiredPermission, } = params;

        const admins = await User.find({ role: Role.ADMIN, isActive: true, })
            .select("_id")
            .lean();

        const results = await Promise.allSettled(
            admins.map(async (admin) => {
                const adminId = admin._id.toString();
                const hasPermission = await this.hasAdminPermission(adminId, requiredPermission,);

                if (!hasPermission) {
                    return;
                }

                await NotificationService.createNotification({
                    recipientId: adminId,
                    recipientRole: Role.ADMIN,
                    title,
                    message,
                    type: "SYSTEM",
                    referenceId: requestId,
                    dedupeKey: this.generateDedupeKey(requestId, event, adminId,),
                    showInApp: true,
                });
            }),
        );

        for (const result of results) {
            if (result.status === "rejected") {
                console.error("Family research admin notification failed:", requestId, event, result.reason,);
            }
        }
    }

    // Synchronize notifications from database state
    static async syncNotifications(requestId: string,): Promise<void> {
        try {
            const request = await FamilyResearchRequest
                .findById(requestId)
                .select("_id customerId status amount currency " + "payment.status payment.paidAt " + "completedAt cancelledAt " + "refund.status refund.amount " + "refund.walletTransactionId " + "refund.refundedAt",)
                .lean();

            if (!request) {
                return;
            }

            const customerId = request.customerId.toString();
            const referenceId = request._id.toString();
            const amount = `${request.currency} ${request.amount.toFixed(2)}`;
            const refundAmount = `${request.currency} ${(request.refund?.amount ?? request.amount).toFixed(2)}`;
            const tasks: Promise<unknown>[] = [];

            // 1. Research payment successful
            if (request.status === "IN_PROGRESS" && request.payment.status === "PAID" && request.payment.paidAt) {
                tasks.push(
                    this.notifyAdmins({
                        requestId: referenceId,
                        event: "PAYMENT_SUCCESS",
                        requiredPermission: "family_research.read",
                        title: "Family research payment received",
                        message: `A family research payment of ${amount} ` + `has been received. Open the research ` + `request to review the details.`,
                    }),
                );
            }

            // 2. Research completed
            if (request.status === "COMPLETED" && request.completedAt) {
                tasks.push(
                    this.notifyCustomer({
                        customerId,
                        requestId: referenceId,
                        event: "COMPLETED",
                        title: "Family research completed",
                        message: "Your family member research has been " + "completed successfully. Open your " + "research request to view the result.",
                    }),
                );
            }

            // 3. Research cancelled
            if (request.status === "CANCELLED" && request.cancelledAt) {
                const message = "Your family research request has been cancelled. " + "Open your research request to view its current status.";
                tasks.push(
                    this.notifyCustomer({
                        customerId,
                        requestId: referenceId,
                        event: "CANCELLED",
                        title: "Family research cancelled",
                        message,
                    }),
                );
            }

            // 4. Refund awaiting manual processing
            if (request.status === "CANCELLED" && request.payment.status === "REFUND_PENDING" && request.refund?.status === "PENDING") {
                tasks.push(
                    this.notifyAdmins({
                        requestId: referenceId,
                        event: "REFUND_REQUESTED",
                        requiredPermission: "family_research.refund",
                        title: "Family research refund requested",
                        message: `A family research refund of ${refundAmount} ` + `is awaiting manual processing. Review the ` + `request and process the refund to the ` + `customer's wallet.`,
                    }),
                );

                tasks.push(
                    this.notifyCustomer({
                        customerId,
                        requestId: referenceId,
                        event: "CUSTOMER_REFUND_REQUESTED",
                        title: "Family research refund pending",
                        message: `Your payment of ${refundAmount} has ` + `been received for a cancelled research ` + `request. Your refund is awaiting admin ` + `processing and will be credited to ` + `your GarunX wallet.`,
                    }),
                );
            }

            // 5. Refund credited to wallet
            if (request.status === "CANCELLED" && request.payment.status === "REFUNDED" && request.refund?.status === "SUCCESS" && request.refund.walletTransactionId && request.refund.refundedAt) {
                tasks.push(
                    this.notifyCustomer({
                        customerId,
                        requestId: referenceId,
                        event: "REFUNDED",
                        title: "Family research refund credited",
                        message: `Your family research refund of ${refundAmount} ` + `has been successfully credited to your ` + `GarunX wallet. You can view your wallet ` + `balance or request a withdrawal using ` + `the existing withdrawal facility.`,
                    }),
                );
            }

            // 6. Refund requires attention
            if (request.status === "CANCELLED" && request.payment.status === "REFUND_FAILED" && request.refund?.status === "FAILED") {
                tasks.push(
                    this.notifyAdmins({
                        requestId: referenceId,
                        event: "REFUND_FAILED",
                        requiredPermission: "family_research.refund",
                        title: "Family research refund requires attention",
                        message: `A family research refund of ${refundAmount} ` + `requires administrative attention. Please ` + `review the refund and wallet transaction ` + `records before processing it again.`,
                    }),
                );
            }

            const results = await Promise.allSettled(tasks);
            for (const result of results) {
                if (result.status === "rejected") {
                    console.error("Family research notification failed:", requestId, result.reason,);
                }
            }

        } catch (error) {
            // Notification failures must not reverse committed financial operations.
            console.error("Failed to synchronize family research notifications:", requestId, error,);
        }
    }
}