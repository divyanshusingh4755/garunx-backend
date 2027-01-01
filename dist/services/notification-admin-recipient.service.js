import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { NotificationService } from "./notification.service.js";
// Re-read current membership and permissions (not the cached permissions of an old session).
export async function notificationAdminHasPermission(id, permission) {
    const user = await User.findOne({ _id: id, role: Role.ADMIN, isActive: true, isComplete: true })
        .select("rbacRoles").populate({ path: "rbacRoles", match: { isActive: true },
        select: "key isSystem isActive permissions",
        populate: { path: "permissions", match: { isActive: true }, select: "key isActive" } }).lean();
    const roles = user?.rbacRoles;
    return !!roles?.some(r => r.isActive && ((r.isSystem && r.key === "SUPER_ADMIN") ||
        r.permissions?.some(p => p.isActive && p.key === permission)));
}
export async function notifyPermissionedAdmins(params) {
    const admins = User.find({ role: Role.ADMIN, isActive: true, isComplete: true })
        .select("_id isEmailVerified email").lean().cursor();
    for await (const admin of admins) {
        const id = String(admin._id);
        if (!await notificationAdminHasPermission(id, params.permission))
            continue;
        await NotificationService.createFromTemplate({
            recipientId: id, recipientRole: Role.ADMIN, templateCode: params.code,
            dedupeKey: `OUTBOX-${params.eventId}-ADMIN-${id}`, referenceId: params.referenceId,
            ...(params.variables && { variables: params.variables }),
            channels: { email: !!admin.email && admin.isEmailVerified === true, push: true },
        });
    }
}
//# sourceMappingURL=notification-admin-recipient.service.js.map