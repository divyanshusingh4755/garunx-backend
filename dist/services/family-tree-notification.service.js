import { Types } from "mongoose";
import { Role } from "../types/rbac.js";
import { NotificationService } from "./notification.service.js";
import { accessEventPolicy } from "../utils/familyTreeEmail.js";
import { accessRecipient, currentAccessState, loadAccessRequest, queueExternalInvitation, } from "./family-tree-notification-access.service.js";
export class FamilyTreeNotificationService {
    static async handle(params) {
        const { eventId, eventType, aggregateId, payload } = params;
        const policy = accessEventPolicy(eventType);
        if (!policy ||
            !Types.ObjectId.isValid(aggregateId) ||
            payload.requestId !== aggregateId ||
            eventId !== eventType + ":" + aggregateId)
            throw new Error("Invalid family tree access event");
        const request = await loadAccessRequest(aggregateId);
        const [type, status, recipients] = policy;
        if (!request || !(await currentAccessState(request, type, status)))
            return { skipped: true };
        for (const [code, target] of recipients) {
            const user = await accessRecipient(request, target);
            if (!user) {
                if (target === "invitee")
                    await queueExternalInvitation(request);
                continue;
            }
            const recipientId = user._id.toString();
            await NotificationService.createFromTemplate({
                recipientId,
                recipientRole: Role.USER,
                templateCode: code,
                referenceId: aggregateId,
                dedupeKey: `OUTBOX-${eventId}-USER-${recipientId}`,
                channels: { email: Boolean(user.email), push: true },
            });
        }
        return { processed: true };
    }
}
//# sourceMappingURL=family-tree-notification.service.js.map