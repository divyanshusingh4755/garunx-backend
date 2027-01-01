import { Types } from "mongoose";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { hasActiveResearchPermission, researchEmailCurrent, researchEmailTemplate, } from "../utils/familyResearchEmail.js";
// This projection deliberately excludes research descriptions, family data, internal notes and gateway sessions.
export const loadResearchEmailRequest = (requestId) => FamilyResearchRequest.findById(requestId)
    .select("customerId status amount currency payment.status payment.provider payment.orderId payment.providerPaymentId payment.paidAt completedAt resultMemberId cancelledAt refund.status refund.amount refund.walletTransactionId refund.refundedAt")
    .lean();
export async function hasResearchPermission(adminId, permission, email) {
    const admin = await User.findOne({
        _id: adminId,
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
    // Same active-role / system super-admin semantics as the existing fresh withdrawal permission check.
    return Boolean(admin && hasActiveResearchPermission(admin.rbacRoles, permission));
}
export async function isResearchEmailEligible(code, requestId, recipientId, role, email) {
    const template = researchEmailTemplate(code);
    if (!template || !requestId || !Types.ObjectId.isValid(requestId))
        return false;
    const request = await loadResearchEmailRequest(requestId);
    if (!request || !researchEmailCurrent(code, request, requestId))
        return false;
    if (template.target === "admin") {
        return (role === Role.ADMIN && (await hasResearchPermission(recipientId, template.permission, email)));
    }
    return (role === Role.USER &&
        request.customerId.toString() === recipientId &&
        Boolean(await User.exists({
            _id: recipientId,
            role: Role.USER,
            email,
            isActive: true,
            isOtpVerified: true,
            isEmailVerified: true,
        })));
}
//# sourceMappingURL=family-research-email-access.service.js.map