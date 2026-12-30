import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { NotificationService } from "./notification.service.js";
import { hasResearchPermission, loadResearchEmailRequest, } from "./family-research-email-access.service.js";
import { researchEmailCurrent, researchEmailTemplate, researchEmailVariables, researchEventCodes, } from "../utils/familyResearchEmail.js";
export class FamilyResearchEmailService {
    static async handle(params) {
        const { eventId, eventType, aggregateId: requestId, payload } = params;
        const codes = researchEventCodes(eventType);
        if (!codes ||
            !Types.ObjectId.isValid(requestId) ||
            payload.requestId !== requestId ||
            eventId !== eventType + ":" + requestId)
            throw new Error("Invalid family research email event");
        const request = await loadResearchEmailRequest(requestId);
        if (!request)
            return { skipped: true };
        for (const code of codes) {
            if (!researchEmailCurrent(code, request, requestId))
                continue;
            const template = researchEmailTemplate(code);
            // Preserve existing bell and socket notifications. Only email is added by this outbox.
            const notify = async (recipientId, role) => NotificationService.createFromTemplate({
                recipientId,
                recipientRole: role,
                templateCode: code,
                referenceId: requestId,
                variables: researchEmailVariables(code, request),
                // Stable across both cancellation and late-payment event paths.
                dedupeKey: `FAMILY_RESEARCH_EMAIL:${requestId}:${code}:${recipientId}`,
                channels: { email: true, inApp: false, push: false },
            });
            if (template.target === "customer") {
                const customer = await User.findOne({
                    _id: request.customerId,
                    role: Role.USER,
                    isActive: true,
                    isOtpVerified: true,
                })
                    .select("_id email")
                    .lean();
                if (customer?.email)
                    await notify(customer._id.toString(), Role.USER);
            }
            else {
                const admins = User.find({ role: Role.ADMIN, isActive: true, isComplete: true })
                    .select("_id email")
                    .lean()
                    .cursor();
                for await (const admin of admins) {
                    const id = admin._id.toString();
                    if (admin.email && (await hasResearchPermission(id, template.permission, admin.email)))
                        await notify(id, Role.ADMIN);
                }
            }
        }
        return { processed: true };
    }
}
//# sourceMappingURL=family-research-email.service.js.map