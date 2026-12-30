import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { UserQueryMessage } from "../models/userQueryMessage.model.js";
import { Role } from "../types/rbac.js";
import { NotificationService } from "./notification.service.js";
import { isSupportAdmin, loadSupportQuery, loadSupportReview, } from "./support-email-access.service.js";
import { queryEmailCurrent, reviewEmailCurrent } from "../utils/supportEmail.js";
const visibilityCodes = {
    HIDDEN: "REVIEW_HIDDEN",
    UNPUBLISHED: "REVIEW_UNPUBLISHED",
    PUBLISHED: "REVIEW_PUBLISHED",
};
export class SupportEmailService {
    static async handle(params) {
        const { eventId, eventType, aggregateId: id, payload } = params;
        if (!Types.ObjectId.isValid(id))
            throw new Error("Invalid support event reference");
        // Existing bell/push producer paths are untouched; new supplemental events only add email.
        const notify = async (code, recipientId, role) => NotificationService.createFromTemplate({
            templateCode: code,
            recipientId,
            recipientRole: role,
            referenceId: id,
            dedupeKey: `OUTBOX-${eventId}-${code}-${role}-${recipientId}`,
            channels: { email: true, push: false, inApp: false },
        });
        if (eventType === "REVIEW.VISIBILITY_CHANGED") {
            if (payload.reviewId !== id ||
                typeof payload.visibility !== "string" ||
                !Object.hasOwn(visibilityCodes, payload.visibility) ||
                !eventId.startsWith(eventType + ":" + id + ":") ||
                !/^\d+$/.test(eventId.split(":").at(-1) ?? ""))
                throw new Error("Invalid review visibility event");
            const review = await loadSupportReview(id);
            if (!review)
                return { skipped: true };
            const code = visibilityCodes[payload.visibility];
            const role = review.direction === "CUSTOMER_TO_COORDINATOR" ? Role.USER : Role.COORDINATOR;
            if (!reviewEmailCurrent(code, review, review.reviewerId.toString(), role))
                return { skipped: true };
            const recipient = await User.findOne({
                _id: review.reviewerId,
                role,
                isActive: true,
                isOtpVerified: true,
            })
                .select("_id email")
                .lean();
            if (recipient?.email)
                await notify(code, recipient._id.toString(), role);
            return { processed: true };
        }
        if (!["QUERY.CREATED", "QUERY.UNASSIGNED_REPLY", "QUERY.IN_PROGRESS"].includes(eventType) ||
            payload.queryId !== id)
            throw new Error("Invalid query email event");
        if (eventType === "QUERY.UNASSIGNED_REPLY") {
            if (typeof payload.messageId !== "string" ||
                !Types.ObjectId.isValid(payload.messageId) ||
                eventId !== eventType + ":" + payload.messageId)
                throw new Error("Invalid query reply event");
        }
        else if (eventId !== eventType + ":" + id)
            throw new Error("Invalid query event identifier");
        const query = await loadSupportQuery(id);
        if (!query)
            return { skipped: true };
        const role = query.requesterType === "USER" ? Role.USER : Role.COORDINATOR;
        if (eventType === "QUERY.CREATED" || eventType === "QUERY.IN_PROGRESS") {
            const code = eventType === "QUERY.CREATED" ? "QUERY_CREATED" : "QUERY_IN_PROGRESS";
            if (queryEmailCurrent(code, query, query.requesterId.toString(), role)) {
                const user = await User.findOne({
                    _id: query.requesterId,
                    role,
                    isActive: true,
                    isOtpVerified: true,
                })
                    .select("_id email")
                    .lean();
                if (user?.email)
                    await notify(code, user._id.toString(), role);
            }
        }
        if (eventType === "QUERY.UNASSIGNED_REPLY") {
            if (typeof payload.messageId !== "string" ||
                !(await UserQueryMessage.exists({
                    _id: payload.messageId,
                    queryId: id,
                    senderId: query.requesterId,
                    senderType: query.requesterType,
                })))
                return { skipped: true };
        }
        if (eventType === "QUERY.CREATED" || eventType === "QUERY.UNASSIGNED_REPLY") {
            const code = eventType === "QUERY.CREATED" ? "QUERY_NEW_ADMIN" : "QUERY_UNASSIGNED_REPLY";
            if (!queryEmailCurrent(code, query, "", Role.ADMIN))
                return { skipped: true };
            const admins = User.find({ role: Role.ADMIN, isActive: true, isComplete: true })
                .select("_id email")
                .lean()
                .cursor();
            for await (const admin of admins) {
                if (admin.email && (await isSupportAdmin(admin._id.toString(), admin.email)))
                    await notify(code, admin._id.toString(), Role.ADMIN);
            }
        }
        return { processed: true };
    }
}
//# sourceMappingURL=support-email.service.js.map