import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { RbacService } from "./rbac.service.js";
import { NotificationService } from "./notification.service.js";
import { notificationEmailQueue } from "../queues/notification-email.queue.js";
export class AccountEmailService {
    static async notify(userId, role, code, eventId, email) {
        try {
            await NotificationService.createFromTemplate({
                recipientId: userId,
                recipientRole: role,
                templateCode: code,
                dedupeKey: `${code}:${eventId}:${userId}`,
                channels: { email, push: false },
            });
        }
        catch {
            console.error(`[ACCOUNT EMAIL] ${code} notification failed`);
        }
    }
    static async notifyAdmins(permission, code, eventId) {
        try {
            const admins = User.find({ role: Role.ADMIN, isActive: true, isComplete: true })
                .select("_id email")
                .lean()
                .cursor();
            for await (const admin of admins) {
                try {
                    const id = admin._id.toString();
                    const access = await RbacService.getUserAccess(id);
                    const roles = access?.rbacRoles;
                    if (access?.role !== Role.ADMIN ||
                        !roles?.some((r) => r.isActive &&
                            ((r.isSystem && r.key === "SUPER_ADMIN") ||
                                r.permissions?.some((p) => p.isActive && p.key === permission))))
                        continue;
                    await this.notify(id, Role.ADMIN, code, eventId, Boolean(admin.email));
                }
                catch {
                    console.error("[ACCOUNT EMAIL] Admin notification failed");
                }
            }
        }
        catch {
            console.error("[ACCOUNT EMAIL] Admin lookup failed");
        }
    }
    static async applicationEmail(applicationId, event) {
        try {
            await notificationEmailQueue.add("admin-application-email", { kind: "admin-application", applicationId, event }, { jobId: `admin-application-${applicationId}-${event}` });
        }
        catch {
            console.error("[ACCOUNT EMAIL] Application email enqueue failed");
        }
    }
}
//# sourceMappingURL=account-email.service.js.map