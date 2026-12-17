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
                await OutboxService.createEvent({
                    eventId: eventType + ":" + requestId, eventType,
                    aggregateType: "FAMILY_RESEARCH_REQUEST", aggregateId: requestId,
                    payload: { requestId }, session,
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