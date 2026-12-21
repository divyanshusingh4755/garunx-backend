import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { withResearchEmailEvent } from "./family-research-email-outbox.service.js";
import { Types } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { Booking } from "../models/booking.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { FamilyResearchConfigService } from "./family-research-config.service.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";
import { FamilyLinkRelation, Gender } from "../types/enums.js";
import { Role } from "../types/rbac.js";
import { HttpError } from "../utils/httpError.js";

interface CreateFamilyResearchRequestParams {
    actorId: string;
    actorRole: string;
    relatedToMemberId: string;
    relationshipToMember: FamilyLinkRelation;
    description?: string | null;
    bookingId?: string | null;
}

interface ResolvedResearchRequestAccess {
    treeOwnerId: string;
    customerId: string;
    createdBy: string;
    bookingId: string | null;
}

export class FamilyResearchRequestService {

    // Resolve request ownership and access
    private static async resolveRequestAccess(params: CreateFamilyResearchRequestParams): Promise<ResolvedResearchRequestAccess> {
        const { actorId, actorRole, bookingId } = params;

        if (!Types.ObjectId.isValid(actorId)) {
            throw new HttpError(401, "Unauthorized");
        }

        if (bookingId != null && !Types.ObjectId.isValid(bookingId)) {
            throw new HttpError(400, "Invalid booking ID");
        }

        // USER
        if (actorRole === Role.USER) {
            const access = await this.resolveCustomerAccess(actorId);

            if (bookingId) {
                const booking = await Booking.exists({
                    _id: new Types.ObjectId(bookingId),
                    userId: new Types.ObjectId(actorId),
                    isDeleted: false,
                    status: "IN_PROGRESS",
                });

                if (!booking) {
                    throw new HttpError(403, "Not authorized to create research request for this booking");
                }
            }

            return {
                treeOwnerId: access.ownerId,
                customerId: actorId,
                createdBy: actorId,
                bookingId: bookingId ?? null,
            };
        }

        // COORDINATOR
        if (actorRole === Role.COORDINATOR) {

            if (!bookingId) {
                throw new HttpError(400, "Booking ID is required for coordinator research requests");
            }

            const booking = await Booking.findOne({
                _id: new Types.ObjectId(bookingId),
                isDeleted: false,
                status: "IN_PROGRESS",
                "assignment.status": "ACCEPTED",
                "assignment.assignedCoordinatorId": new Types.ObjectId(actorId),
            })
                .select("_id userId")
                .lean();

            if (!booking) {
                throw new HttpError(403, "Not authorized to create research request for this booking");
            }

            if (!booking.userId) {
                throw new HttpError(400, "Booking does not have a registered customer");
            }

            const customerId = booking.userId.toString();
            const access = await this.resolveCustomerAccess(customerId);

            return {
                treeOwnerId: access.ownerId,
                customerId,
                createdBy: actorId,
                bookingId: booking._id.toString(),
            };
        }

        throw new HttpError(403, "Role is not authorized to create research requests");
    }

    // Resolve existing customer family tree
    private static async resolveCustomerAccess(customerId: string) {
        const access = await resolveCustomerFamilyTreeAccess(customerId).catch((error: unknown) => {
            if (error instanceof Error && (error.message === "Verified active account required" || error.message.includes("Not authorized"))
            ) {
                throw new HttpError(403, error.message);
            }

            throw error;
        });

        if (!access.hasFamilyTree || access.type === "NONE") {
            throw new HttpError(400, "Please create your family tree before requesting family member research");
        }

        return access;
    }

    // Create research request
    static async createRequest(params: CreateFamilyResearchRequestParams) {
        const { relatedToMemberId, relationshipToMember, description } = params;

        if (!Types.ObjectId.isValid(relatedToMemberId)) {
            throw new HttpError(400, "Invalid related family member ID");
        }

        if (!Object.values(FamilyLinkRelation).includes(relationshipToMember)) {
            throw new HttpError(400, "Invalid relationship to family member");
        }

        // 1. Resolve authorized family tree.
        const access = await this.resolveRequestAccess(params);
        const treeOwnerObjectId = new Types.ObjectId(access.treeOwnerId);
        const relatedMemberObjectId = new Types.ObjectId(relatedToMemberId);

        // 2. Validate existing family member.
        const relatedMember = await FamilyMember.findOne({
            _id: relatedMemberObjectId,
            ownerId: treeOwnerObjectId,
            isDeleted: false,
        })
            .select("_id fullName fatherId motherId gender")
            .lean();

        if (!relatedMember) {
            throw new HttpError(404, "Related family member not found");
        }

        if ([FamilyLinkRelation.BROTHER, FamilyLinkRelation.SISTER].includes(relationshipToMember)) {
            const parentIds = [relatedMember.fatherId, relatedMember.motherId]
                .filter((id): id is Types.ObjectId => id != null);
            const parent = await FamilyMember.exists({ _id: { $in: parentIds }, ownerId: treeOwnerObjectId, isDeleted: false });
            if (!parent) throw new HttpError(409, "Add or research the related member's father or mother before requesting a brother or sister.");
        }
        if ([FamilyLinkRelation.SON, FamilyLinkRelation.DAUGHTER].includes(relationshipToMember) && ![Gender.MALE, Gender.FEMALE].includes(relatedMember.gender as Gender)) {
            throw new HttpError(409, "Specify the related member's gender before requesting a son or daughter.");
        }

        // 3. Prevent research for an already recorded active father or mother.
        const existingParentId = relationshipToMember === FamilyLinkRelation.FATHER ? relatedMember.fatherId : relationshipToMember === FamilyLinkRelation.MOTHER ? relatedMember.motherId : null;

        if (existingParentId) {
            const existingParent = await FamilyMember.exists({ _id: existingParentId, ownerId: treeOwnerObjectId, isDeleted: false });
            if (existingParent) {
                throw new HttpError(409, "Requested family member already exists in the family tree");
            }

            // A deleted or missing parent reference must be resolved using existing family tree rules.
            throw new HttpError(409, "A parent reference already exists. Please resolve it before requesting research");
        }

        // 4. Prevent accidental duplicate requests from the same customer.
        const normalizedDescription = description?.trim() || null;
        const existingRequest = await FamilyResearchRequest.findOne({
            treeOwnerId: treeOwnerObjectId,
            customerId: new Types.ObjectId(access.customerId),
            relatedToMemberId: relatedMemberObjectId,
            relationshipToMember,
            description: normalizedDescription,
            status: { $in: ["PENDING_PAYMENT", "IN_PROGRESS"] },
        })
            .select("_id")
            .lean();

        if (existingRequest) {
            throw new HttpError(409, "A research request for this family member is already pending");
        }

        // 5. Get current price from admin configuration.
        const pricing = await FamilyResearchConfigService.getActivePricing();

        // 6. Create research request.
        const researchRequest = await withResearchEmailEvent(DOMAIN_EVENTS.FAMILY_RESEARCH_CREATED, async (session) => {
            const [created] = await FamilyResearchRequest.create([{
                treeOwnerId: treeOwnerObjectId,
                customerId: new Types.ObjectId(access.customerId),
                createdBy: new Types.ObjectId(access.createdBy),
                bookingId: access.bookingId ? new Types.ObjectId(access.bookingId) : null,
                relatedToMemberId: relatedMemberObjectId,
                relationshipToMember,
                description: normalizedDescription,
                status: "PENDING_PAYMENT",
                amount: pricing.amount,
                currency: pricing.currency,
                payment: {
                    status: "PENDING",
                    provider: "CASHFREE",
                },

            }], { session });
            if (!created) throw new Error("Failed to create research request");
            return created;
        }, created => created._id.toString()).catch((error: unknown) => {

            if (
                (error as { code?: number })?.code === 11000
            ) {

                throw new HttpError(
                    409,
                    "A research request for this family member is already pending",
                );
            }

            throw error;
        });

        // 7. Return customer-facing response.
        return {
            requestId: researchRequest._id,
            treeOwnerId: researchRequest.treeOwnerId,
            customerId: researchRequest.customerId,
            createdBy: researchRequest.createdBy,
            bookingId: researchRequest.bookingId,
            relatedToMember: {
                _id: relatedMember._id,
                fullName: relatedMember.fullName,
            },
            relationshipToMember: researchRequest.relationshipToMember,
            description: researchRequest.description,
            status: researchRequest.status,
            amount: researchRequest.amount,
            currency: researchRequest.currency,
            paymentStatus: researchRequest.payment.status,
            createdAt: researchRequest.createdAt,
        };
    }
}