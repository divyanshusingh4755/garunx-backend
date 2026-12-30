import { User } from "../models/user.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { Role } from "../types/rbac.js";
import { hasWithdrawalApproval, withdrawalState, walletTemplate, } from "../utils/walletNotificationPolicy.js";
// Query fresh RBAC state so an expired permission cache cannot authorize a financial alert.
export async function isWithdrawalApprover(userId) {
    const admin = await User.findOne({
        _id: userId,
        role: Role.ADMIN,
        isActive: true,
        isComplete: true,
    })
        .select("rbacRoles")
        .populate({
        path: "rbacRoles",
        match: { isActive: true },
        select: "key isActive isSystem permissions",
        populate: { path: "permissions", match: { isActive: true }, select: "key isActive" },
    })
        .lean();
    return Boolean(admin && hasWithdrawalApproval(admin.rbacRoles));
}
export async function isFinancialEmailEligible(code, referenceId, recipientId, role) {
    if (!referenceId)
        return false;
    const expectedState = withdrawalState(code);
    if (expectedState) {
        const request = await WithdrawalRequest.findById(referenceId)
            .select("ownerId ownerRole status")
            .lean();
        if (!request || request.status !== expectedState)
            return false;
        if (code === "WITHDRAWAL_PENDING_ADMIN")
            return role === Role.ADMIN && (await isWithdrawalApprover(recipientId));
        return request.ownerId.toString() === recipientId && request.ownerRole === role;
    }
    const transaction = await WalletTransaction.findById(referenceId)
        .select("ownerId ownerRole type direction")
        .lean();
    if (!transaction ||
        transaction.ownerId.toString() !== recipientId ||
        transaction.ownerRole !== role)
        return false;
    return walletTemplate(transaction.type, transaction.direction) === code;
}
//# sourceMappingURL=wallet-notification-access.service.js.map