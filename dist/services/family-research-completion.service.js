import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { withResearchEmailEvent } from "./family-research-email-outbox.service.js";
import { Types } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { FamilyLinkRelation, FamilyRelation, Gender } from "../types/enums.js";
import { HttpError } from "../utils/httpError.js";
import { FamilyResearchNotificationService } from "./family-research-notification.service.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";
export class FamilyResearchCompletionService {
    // Compare ObjectIds
    static idsMatch(first, second) {
        return Boolean(first && second && first.equals(second));
    }
    // Validate actual family relationship
    static validateRelationship(relatedMember, resultMember, relationship) {
        const relatedId = relatedMember._id;
        const resultId = resultMember._id;
        let valid = false;
        switch (relationship) {
            case FamilyLinkRelation.FATHER:
                valid =
                    resultMember.gender === Gender.MALE && this.idsMatch(relatedMember.fatherId, resultId);
                break;
            case FamilyLinkRelation.MOTHER:
                valid =
                    resultMember.gender === Gender.FEMALE && this.idsMatch(relatedMember.motherId, resultId);
                break;
            case FamilyLinkRelation.SON:
                valid =
                    resultMember.gender === Gender.MALE &&
                        (this.idsMatch(resultMember.fatherId, relatedId) ||
                            this.idsMatch(resultMember.motherId, relatedId));
                break;
            case FamilyLinkRelation.DAUGHTER:
                valid =
                    resultMember.gender === Gender.FEMALE &&
                        (this.idsMatch(resultMember.fatherId, relatedId) ||
                            this.idsMatch(resultMember.motherId, relatedId));
                break;
            case FamilyLinkRelation.HUSBAND:
                valid =
                    resultMember.gender === Gender.MALE &&
                        relatedMember.spouseIds.some((id) => id.equals(resultId)) &&
                        resultMember.spouseIds.some((id) => id.equals(relatedId));
                break;
            case FamilyLinkRelation.WIFE:
                valid =
                    resultMember.gender === Gender.FEMALE &&
                        relatedMember.spouseIds.some((id) => id.equals(resultId)) &&
                        resultMember.spouseIds.some((id) => id.equals(relatedId));
                break;
            case FamilyLinkRelation.BROTHER:
            case FamilyLinkRelation.SISTER: {
                const expectedGender = relationship === FamilyLinkRelation.BROTHER ? Gender.MALE : Gender.FEMALE;
                const sameFather = this.idsMatch(relatedMember.fatherId, resultMember.fatherId);
                const sameMother = this.idsMatch(relatedMember.motherId, resultMember.motherId);
                const conflictingFather = Boolean(relatedMember.fatherId && resultMember.fatherId && !sameFather);
                const conflictingMother = Boolean(relatedMember.motherId && resultMember.motherId && !sameMother);
                valid =
                    resultMember.gender === expectedGender &&
                        (sameFather || sameMother) &&
                        !conflictingFather &&
                        !conflictingMother;
                break;
            }
            default:
                valid = false;
        }
        if (!valid) {
            throw new HttpError(409, "Result member does not match the requested family relationship");
        }
    }
    // Complete paid research request
    static async completeRequest(params) {
        const { requestId, adminId, resultMemberId, adminNotes } = params;
        if (!Types.ObjectId.isValid(requestId)) {
            throw new HttpError(400, "Invalid research request ID");
        }
        if (!Types.ObjectId.isValid(adminId)) {
            throw new HttpError(401, "Unauthorized");
        }
        if (!Types.ObjectId.isValid(resultMemberId)) {
            throw new HttpError(400, "Invalid result member ID");
        }
        const requestObjectId = new Types.ObjectId(requestId);
        const resultObjectId = new Types.ObjectId(resultMemberId);
        const adminObjectId = new Types.ObjectId(adminId);
        // 1. Find research request.
        const request = await FamilyResearchRequest.findById(requestObjectId);
        if (!request) {
            throw new HttpError(404, "Research request not found");
        }
        // 2. Handle repeated completion requests.
        if (request.status === "COMPLETED") {
            if (this.idsMatch(request.resultMemberId, resultObjectId)) {
                await FamilyResearchNotificationService.syncNotifications(request._id.toString());
                return {
                    requestId: request._id,
                    status: request.status,
                    paymentStatus: request.payment.status,
                    resultMemberId: request.resultMemberId,
                    completedBy: request.completedBy,
                    completedAt: request.completedAt,
                    alreadyCompleted: true,
                };
            }
            throw new HttpError(409, "Research request has already been completed");
        }
        // 3. Only successfully paid requests can be completed.
        if (request.status !== "IN_PROGRESS" ||
            request.payment.status !== "PAID" ||
            !request.payment.providerPaymentId ||
            !request.payment.paidAt ||
            request.refund != null) {
            throw new HttpError(409, "Research request is not eligible for completion");
        }
        // Verify that the paying customer still has
        // access to the original research family tree.
        const customerAccess = await resolveCustomerFamilyTreeAccess(request.customerId.toString()).catch((error) => {
            if (error instanceof Error &&
                (error.message === "Verified active account required" ||
                    error.message.includes("Not authorized"))) {
                throw new HttpError(409, "Customer no longer has access to the research family tree");
            }
            throw error;
        });
        if (!customerAccess.hasFamilyTree ||
            customerAccess.type === "NONE" ||
            customerAccess.ownerId !== request.treeOwnerId.toString()) {
            throw new HttpError(409, "Customer no longer has access to the original family tree. Review the request before completion.");
        }
        // 4. Find the original related member and the researched member.
        const [relatedMember, resultMember] = await Promise.all([
            FamilyMember.findOne({
                _id: request.relatedToMemberId,
                ownerId: request.treeOwnerId,
                isDeleted: false,
            }),
            FamilyMember.findOne({ _id: resultObjectId, ownerId: request.treeOwnerId, isDeleted: false }),
        ]);
        if (!relatedMember) {
            throw new HttpError(409, "Original related family member is no longer available");
        }
        if (!resultMember) {
            throw new HttpError(404, "Result family member not found in the requested family tree");
        }
        // 5. Prevent invalid result members.
        if (resultMember._id.equals(relatedMember._id) ||
            resultMember.relation === FamilyRelation.SELF) {
            throw new HttpError(400, "Invalid result family member");
        }
        // 6. Ensure the result was added after the research payment.
        if (resultMember.createdAt.getTime() < request.payment.paidAt.getTime()) {
            throw new HttpError(409, "Result member existed before the research payment");
        }
        // 7. Validate the actual graph relationship.
        this.validateRelationship(relatedMember, resultMember, request.relationshipToMember);
        // 8. Prevent reuse of a result member.
        const existingResult = await FamilyResearchRequest.exists({
            _id: { $ne: requestObjectId },
            resultMemberId: resultObjectId,
        });
        if (existingResult) {
            throw new HttpError(409, "This family member is already associated with another research request");
        }
        // 9. Atomically complete the request.
        let completedRequest;
        try {
            completedRequest = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_COMPLETED, (session) => FamilyResearchRequest.findOneAndUpdate({
                _id: requestObjectId,
                status: "IN_PROGRESS",
                "payment.status": "PAID",
                resultMemberId: null,
                refund: null,
            }, {
                $set: {
                    status: "COMPLETED",
                    resultMemberId: resultObjectId,
                    adminNotes: adminNotes?.trim() || null,
                    completedBy: adminObjectId,
                    completedAt: new Date(),
                },
            }, {
                new: true,
                runValidators: true,
                session,
            }).exec(), (result) => result?._id.toString() ?? null);
        }
        catch (error) {
            if (error?.code === 11000) {
                throw new HttpError(409, "Result member is already associated with another research request");
            }
            throw error;
        }
        // 10. Handle concurrent completion.
        if (!completedRequest) {
            const latest = await FamilyResearchRequest.findById(requestObjectId);
            if (latest?.status === "COMPLETED" && this.idsMatch(latest.resultMemberId, resultObjectId)) {
                await FamilyResearchNotificationService.syncNotifications(latest._id.toString());
                return {
                    requestId: latest._id,
                    status: latest.status,
                    paymentStatus: latest.payment.status,
                    resultMemberId: latest.resultMemberId,
                    completedBy: latest.completedBy,
                    completedAt: latest.completedAt,
                    alreadyCompleted: true,
                };
            }
            throw new HttpError(409, "Research request is no longer eligible for completion");
        }
        await FamilyResearchNotificationService.syncNotifications(completedRequest._id.toString());
        return {
            requestId: completedRequest._id,
            treeOwnerId: completedRequest.treeOwnerId,
            customerId: completedRequest.customerId,
            status: completedRequest.status,
            paymentStatus: completedRequest.payment.status,
            resultMemberId: completedRequest.resultMemberId,
            resultMember: {
                _id: resultMember._id,
                fullName: resultMember.fullName,
                relation: resultMember.relation,
                gender: resultMember.gender,
            },
            completedBy: completedRequest.completedBy,
            completedAt: completedRequest.completedAt,
            alreadyCompleted: false,
        };
    }
}
//# sourceMappingURL=family-research-completion.service.js.map