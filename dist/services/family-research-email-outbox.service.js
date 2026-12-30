import { AuditLogService } from "./audit-log.service.js";
import mongoose, {} from "mongoose";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { OutboxService } from "./outbox.service.js";
// Only MongoDB writes belong in the callback. Existing gateway reconciliation happens outside this transaction.
export async function withResearchEmailEvent(eventType, mutate, changedRequestId) {
    const session = await mongoose.startSession();
    try {
        return await session.withTransaction(async () => {
            const result = await mutate(session);
            const requestId = changedRequestId(result);
            if (requestId) {
                if (eventType === DOMAIN_EVENTS.FAMILY_RESEARCH_PAYMENT_CONFIRMED ||
                    eventType === DOMAIN_EVENTS.FAMILY_RESEARCH_REFUND_PENDING) {
                    await AuditLogService.record({
                        actorRole: "SYSTEM",
                        action: eventType === DOMAIN_EVENTS.FAMILY_RESEARCH_PAYMENT_CONFIRMED
                            ? "finance.research.payment_confirmed"
                            : "finance.research.refund_pending",
                        resourceType: "family_research_request",
                        resourceId: requestId,
                        outcome: "SUCCESS",
                    }, session);
                }
                await OutboxService.createEvent({
                    eventId: eventType + ":" + requestId,
                    eventType,
                    aggregateType: "FAMILY_RESEARCH_REQUEST",
                    aggregateId: requestId,
                    payload: { requestId },
                    session,
                });
            }
            return result;
        });
    }
    finally {
        await session.endSession();
    }
}
//# sourceMappingURL=family-research-email-outbox.service.js.map