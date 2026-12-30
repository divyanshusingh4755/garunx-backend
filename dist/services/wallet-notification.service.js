import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { Role } from "../types/rbac.js";
import { NotificationService } from "./notification.service.js";
import { isWithdrawalApprover } from "./wallet-notification-access.service.js";
import { formatWalletAmount, walletTemplate, withdrawalState, WITHDRAWAL_EVENT_CODES, } from "../utils/walletNotificationPolicy.js";
function id(value) {
    if (typeof value !== "string" || !Types.ObjectId.isValid(value))
        throw new Error("Invalid financial event reference");
    return value;
}
function verifyOwner(payload, ownerId, ownerRole, amount) {
    if (id(payload.ownerId) !== ownerId ||
        payload.ownerRole !== ownerRole ||
        (ownerRole !== Role.USER && ownerRole !== Role.COORDINATOR) ||
        typeof payload.amount !== "number" ||
        payload.amount !== amount)
        throw new Error("Financial event does not match persisted owner or amount");
}
export class WalletNotificationService {
    static async handleWallet(params) {
        const { payload, eventType, aggregateId, eventId } = params;
        const transactionId = id(payload.transactionId);
        if (eventId !== eventType + ":" + transactionId)
            throw new Error("Invalid wallet event identifier");
        const transaction = await WalletTransaction.findById(transactionId)
            .select("walletId ownerId ownerRole type direction amount")
            .lean();
        if (!transaction ||
            transaction.walletId.toString() !== id(aggregateId) ||
            payload.transactionType !== transaction.type ||
            transaction.direction !== (eventType === "WALLET.CREDITED" ? "CREDIT" : "DEBIT"))
            throw new Error("Wallet event does not match persisted transaction");
        const ownerId = transaction.ownerId.toString();
        verifyOwner(payload, ownerId, transaction.ownerRole, transaction.amount);
        const code = walletTemplate(transaction.type, transaction.direction);
        if (!code)
            return { skipped: true, reason: "HANDLED_BY_RELATED_EVENT" };
        return NotificationService.createFromTemplate({
            recipientId: ownerId,
            recipientRole: transaction.ownerRole,
            templateCode: code,
            referenceId: transactionId,
            dedupeKey: `OUTBOX-${eventId}-${transaction.ownerRole}-${ownerId}`,
            variables: {
                amount: formatWalletAmount(transaction.amount),
                transactionReference: transactionId,
            },
            // Family research already creates its own in-app refund notification. Send only the missing email.
            channels: {
                email: true,
                push: transaction.type !== "FAMILY_RESEARCH_REFUND",
                inApp: transaction.type !== "FAMILY_RESEARCH_REFUND",
            },
        });
    }
    static async handleWithdrawal(params) {
        const { payload, eventType, aggregateId, eventId } = params;
        const requestId = id(payload.withdrawalRequestId);
        if (id(aggregateId) !== requestId ||
            eventId !== eventType + ":" + requestId ||
            !Object.hasOwn(WITHDRAWAL_EVENT_CODES, eventType))
            throw new Error("Invalid withdrawal event identifier");
        const code = WITHDRAWAL_EVENT_CODES[eventType];
        // Deliberately omit bank account data, admin notes, and payment reference from the projection.
        const request = await WithdrawalRequest.findById(requestId)
            .select("ownerId ownerRole amount status")
            .lean();
        if (!request)
            throw new Error("Withdrawal event has no persisted request");
        const ownerId = request.ownerId.toString();
        verifyOwner(payload, ownerId, request.ownerRole, request.amount);
        if (request.status !== withdrawalState(code))
            return { skipped: true, reason: "WITHDRAWAL_STATUS_CHANGED" };
        const result = await NotificationService.createFromTemplate({
            recipientId: ownerId,
            recipientRole: request.ownerRole,
            templateCode: code,
            referenceId: requestId,
            dedupeKey: `OUTBOX-${eventId}-${request.ownerRole}-${ownerId}`,
            variables: { amount: formatWalletAmount(request.amount), withdrawalReference: requestId },
            channels: { email: true, push: true },
        });
        if (code === "WITHDRAWAL_REQUESTED") {
            const admins = User.find({ role: Role.ADMIN, isActive: true, isComplete: true })
                .select("_id email")
                .lean()
                .cursor();
            for await (const admin of admins) {
                const adminId = admin._id.toString();
                if (!(await isWithdrawalApprover(adminId)))
                    continue;
                // No owner identity or bank details in the administrator email.
                await NotificationService.createFromTemplate({
                    recipientId: adminId,
                    recipientRole: Role.ADMIN,
                    templateCode: "WITHDRAWAL_PENDING_ADMIN",
                    referenceId: requestId,
                    dedupeKey: `OUTBOX-${eventId}-ADMIN-${adminId}`,
                    variables: { withdrawalReference: requestId },
                    channels: { email: Boolean(admin.email), push: true },
                });
            }
        }
        return result;
    }
}
//# sourceMappingURL=wallet-notification.service.js.map