import { type ClientSession } from "mongoose";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
export type ResearchEmailEvent =
  | typeof DOMAIN_EVENTS.FAMILY_RESEARCH_CREATED
  | typeof DOMAIN_EVENTS.FAMILY_RESEARCH_PAYMENT_CONFIRMED
  | typeof DOMAIN_EVENTS.FAMILY_RESEARCH_COMPLETED
  | typeof DOMAIN_EVENTS.FAMILY_RESEARCH_CANCELLED
  | typeof DOMAIN_EVENTS.FAMILY_RESEARCH_REFUND_PENDING;
export declare function withResearchEmailEvent<T>(
  eventType: ResearchEmailEvent,
  mutate: (session: ClientSession) => Promise<T>,
  changedRequestId: (result: T) => string | null,
): Promise<T>;
//# sourceMappingURL=family-research-email-outbox.service.d.ts.map
