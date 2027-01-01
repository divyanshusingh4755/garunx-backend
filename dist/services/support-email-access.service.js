import { Types } from "mongoose";
import { UserQuery } from "../models/userQuery.model.js";
import { Review } from "../models/review.model.js";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { SUPPORT_ADMIN_CODES, queryEmailCurrent, reviewEmailCurrent, supportEmailContent, } from "../utils/supportEmail.js";
import { hasActiveResearchPermission } from "../utils/familyResearchEmail.js";
export const loadSupportQuery = (referenceId) => UserQuery.findById(referenceId)
    .select("requesterId requesterType queryReference assignedAdminId status isDeleted")
    .lean();
export const loadSupportReview = (referenceId) => Review.findById(referenceId)
    .select("reviewerId revieweeId direction visibility isDeleted deletedBy")
    .lean();
export async function isSupportAdmin(id, email) {
    const user = await User.findOne({
        _id: id,
        role: Role.ADMIN,
        isActive: true,
        isComplete: true,
        ...(email && { email }),
    })
        .select("rbacRoles")
        .populate({
        path: "rbacRoles",
        match: { isActive: true },
        select: "key isActive isSystem permissions",
        populate: { path: "permissions", match: { isActive: true }, select: "key isActive" },
    })
        .lean();
    return Boolean(user && hasActiveResearchPermission(user.rbacRoles, "user_query.read"));
}
// Return the freshly verified safe content, or null. No subject, chat body, URLs or review text are selected.
export async function authorizedSupportEmail(code, referenceId, recipientId, role, email) {
    if (!supportEmailContent(code) || !referenceId || !Types.ObjectId.isValid(referenceId))
        return null;
    if (SUPPORT_ADMIN_CODES.has(code)) {
        if (role !== Role.ADMIN || !(await isSupportAdmin(recipientId, email)))
            return null;
    }
    else if (![Role.USER, Role.COORDINATOR].includes(role) ||
        !(await User.exists({
            _id: recipientId,
            role,
            email,
            isActive: true,
            isOtpVerified: true,
            isEmailVerified: true,
        })))
        return null;
    if (code.startsWith("QUERY_")) {
        const query = await loadSupportQuery(referenceId);
        return query && queryEmailCurrent(code, query, recipientId, role)
            ? supportEmailContent(code, query.queryReference)
            : null;
    }
    const review = await loadSupportReview(referenceId);
    return review && reviewEmailCurrent(code, review, recipientId, role)
        ? supportEmailContent(code)
        : null;
}
//# sourceMappingURL=support-email-access.service.js.map