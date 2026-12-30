import { Types } from "mongoose";
import { FamilyLinkRelation } from "../types/enums.js";
interface CreateFamilyResearchRequestParams {
    actorId: string;
    actorRole: string;
    relatedToMemberId: string;
    relationshipToMember: FamilyLinkRelation;
    description?: string | null;
    bookingId?: string | null;
}
export declare class FamilyResearchRequestService {
    private static resolveRequestAccess;
    private static resolveCustomerAccess;
    static createRequest(params: CreateFamilyResearchRequestParams): Promise<{
        requestId: Types.ObjectId;
        treeOwnerId: Types.ObjectId;
        customerId: Types.ObjectId;
        createdBy: Types.ObjectId;
        bookingId: Types.ObjectId | null | undefined;
        relatedToMember: {
            _id: Types.ObjectId;
            fullName: string;
        };
        relationshipToMember: FamilyLinkRelation;
        description: string | null | undefined;
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        amount: number;
        currency: "INR";
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        createdAt: Date;
    }>;
}
export {};
//# sourceMappingURL=family-research-request.service.d.ts.map