import { Types, type ClientSession } from "mongoose";
import { FamilyMember, type IFamilyMember } from "../models/family-member.model.js";

import type {
    FamilyTreeActorContext,
} from "./family-tree.service.js";
import { FamilyLinkRelation } from "../types/enums.js";

export class FamilyTreeMemberAccessService {
    private static isPrivilegedContext(context: FamilyTreeActorContext): boolean {
        if (this.isJoinedUser(context)) return false;
        const role = context.actorRole.trim().toUpperCase();
        return ((role === "ADMIN" && context.source === "ADMIN_MANUAL") || (role === "COORDINATOR" && context.source === "COORDINATOR_BOOKING"));
    }

    static async getLinkedMember(context: FamilyTreeActorContext, session: ClientSession): Promise<IFamilyMember> {
        const member = await FamilyMember.findOne({
            ownerId: new Types.ObjectId(context.ownerId),
            linkedUserId: new Types.ObjectId(context.delegatedCustomerId ?? context.actorId),
            isDeleted: false,
        }).session(session);

        if (!member) {
            throw new Error("Your account is not linked to this family tree");
        }

        return member;
    }

    static async assertCanEditMember(context: FamilyTreeActorContext, target: IFamilyMember, session: ClientSession): Promise<void> {
        // Existing owner authorization.
        if (context.actorId === context.ownerId) {
            return;
        }

        // These contexts must already have passed the existing Admin/Coordinator authorization resolver.
        if (this.isPrivilegedContext(context)) {
            return;
        }

        if (!this.isJoinedUser(context)) {
            throw new Error("Unauthorized family tree operation");
        }

        const self = await this.getLinkedMember(context, session);

        if (target.isDeleted || target.ownerId.toString() !== context.ownerId) {
            throw new Error("Family member not found");
        }

        // Own linked record.
        if (self._id.equals(target._id)) {
            return;
        }

        // Protect the original tree owner's SELF node.
        if (target.relation === "SELF") {
            throw new Error("Not authorized to modify the tree owner's member");
        }

        // Protect another registered user's linked member.
        if (target.linkedUserId) {
            throw new Error("Not authorized to modify another user's linked member");
        }

        // Existing spouse directly connected to SELF.
        const isSpouse = self.spouseIds.some((id) => id.equals(target._id)) && target.spouseIds.some((id) => id.equals(self._id));

        if (isSpouse) {
            return;
        }

        // Existing biological child directly connected to SELF through a parent relationship.
        const isChild = Boolean(target.fatherId?.equals(self._id)) || Boolean(target.motherId?.equals(self._id));

        if (isChild) {
            return;
        }

        throw new Error("You can only edit your own member, spouse, or children");
    }

    static async assertCanAddRelative(context: FamilyTreeActorContext, relatedToMemberId: string, relationship: string, session: ClientSession): Promise<void> {
        if (context.actorId === context.ownerId) {
            return;
        }

        if (this.isPrivilegedContext(context)) {
            return;
        }

        if (!this.isJoinedUser(context)) {
            throw new Error("Unauthorized family tree operation");
        }

        const self = await this.getLinkedMember(context, session);

        if (self._id.toString() !== relatedToMemberId) {
            throw new Error("New relatives must be linked to your own member");
        }

        if (!["HUSBAND", "WIFE", "SON", "DAUGHTER"].includes(relationship)) {
            throw new Error("You cannot add shared ancestors or other branches");
        }
    }

    static async assertCanDeleteBranchMember(actorId: string, ownerId: string, target: IFamilyMember, session: ClientSession): Promise<void> {
        const self = await FamilyMember.findOne({
            ownerId: new Types.ObjectId(ownerId),
            linkedUserId: new Types.ObjectId(actorId),
            isDeleted: false,
        }).session(session);

        if (!self) {
            throw new Error("Not authorized to access this family tree");
        }

        // Protect SELF, registered users and other trees.
        if (
            !target.ownerId.equals(self.ownerId) ||
            target.isDeleted ||
            target._id.equals(self._id) ||
            target.relation === "SELF" ||
            target.linkedUserId
        ) {
            throw new Error("Not authorized to delete this member");
        }

        const isOwnChild = this.isDirectChild(self, target);
        const isOwnSpouse = this.isDirectSpouse(self, target);

        // Only own spouse or direct children.
        if (!isOwnChild && !isOwnSpouse) {
            throw new Error("Not authorized to delete members outside your permitted branch");
        }

        const hasDescendants = await FamilyMember.exists({
            ownerId: self.ownerId,
            isDeleted: false,
            $or: [
                { fatherId: target._id },
                { motherId: target._id },
            ],
        }).session(session);

        if (hasDescendants) {
            throw new Error("Cannot delete a member with surviving descendants");
        }

        // A spouse may only be connected to the linked SELF. A child must not have spouse relationships.
        const hasRestrictedSpouseLinks = target.spouseIds.some((spouseId) => { return (!isOwnSpouse || !spouseId.equals(self._id)); });

        const incomingSpouseFilter = {
            ownerId: self.ownerId,
            isDeleted: false,
            spouseIds: target._id,

            ...(isOwnSpouse
                ? { _id: { $ne: self._id } }
                : {}),
        };

        const hasRestrictedIncomingSpouseLinks = await FamilyMember.exists(incomingSpouseFilter).session(session);
        if (hasRestrictedSpouseLinks || hasRestrictedIncomingSpouseLinks) {
            throw new Error("Cannot delete a member with other spouse relationships");
        }

        // Do not allow deletion of a spouse who is also connected to another ancestral branch.
        if (isOwnSpouse && (target.fatherId || target.motherId)) {
            throw new Error("Cannot delete a spouse connected to another ancestral branch");
        }
    }

    static isJoinedUser(context: FamilyTreeActorContext): boolean {
        return (context.source === "CUSTOMER_SELF" ||
            (context.source === "COORDINATOR_BOOKING" && Boolean(context.delegatedCustomerId))) &&
            (context.delegatedCustomerId ?? context.actorId) !== context.ownerId;
    }

    private static isDirectSpouse(self: IFamilyMember, target: IFamilyMember): boolean {
        return (self.spouseIds.some((id) => id.equals(target._id)) && target.spouseIds.some((id) => id.equals(self._id)));
    }

    private static isDirectChild(self: IFamilyMember, target: IFamilyMember): boolean {
        return (Boolean(target.fatherId?.equals(self._id)) || Boolean(target.motherId?.equals(self._id)));
    }

    static async assertCanManageRelationship(context: FamilyTreeActorContext, familyMember: IFamilyMember, relatedMember: IFamilyMember, relationship: FamilyLinkRelation, operation: "LINK" | "UNLINK", session: ClientSession): Promise<void> {
        // Preserve owner, admin and coordinator authorization.
        if (!this.isJoinedUser(context)) {
            await this.assertOwnerOnly(context);
            return;
        }

        const self = await this.getLinkedMember(context, session);

        // Both members must belong to the same family tree.
        if (!familyMember.ownerId.equals(self.ownerId) || !relatedMember.ownerId.equals(self.ownerId)) {
            throw new Error("Not authorized to manage members outside your family tree");
        }

        // Deleted members cannot participate.
        if (familyMember.isDeleted || relatedMember.isDeleted) {
            throw new Error("Not authorized to manage deleted family members");
        }

        // Prevent self-referencing relationships.
        if (familyMember._id.equals(relatedMember._id)) {
            throw new Error("A family member cannot be related to themselves");
        }

        // Both participating members must belong to the authenticated user's approved branch.
        await this.assertCanEditMember(context, familyMember, session);
        await this.assertCanEditMember(context, relatedMember, session);

        switch (relationship) {
            case FamilyLinkRelation.FATHER:
            case FamilyLinkRelation.MOTHER:
            case FamilyLinkRelation.SON:
            case FamilyLinkRelation.DAUGHTER: {
                const isParentRelationship = relationship === FamilyLinkRelation.FATHER || relationship === FamilyLinkRelation.MOTHER;

                // Normalize the relationship direction.
                const parent = isParentRelationship ? familyMember : relatedMember;
                const child = isParentRelationship ? relatedMember : familyMember;
                const parentIsSelf = parent._id.equals(self._id);
                const parentIsSpouse = this.isDirectSpouse(self, parent);
                const childIsOwnChild = this.isDirectChild(self, child);

                // Never modify the linked user's own ancestral relationships.
                if (child._id.equals(self._id)) {
                    throw new Error("Not authorized to modify your own ancestral relationships");
                }

                // Protect the original tree owner's node.
                if (child.relation === "SELF") {
                    throw new Error("Not authorized to modify the tree owner's relationships");
                }

                // Only manage own children.
                if (!childIsOwnChild) {
                    throw new Error("Not authorized to manage children outside your permitted branch");
                }

                // Parent must be SELF or own spouse.
                if (!parentIsSelf && !parentIsSpouse) {
                    throw new Error("Not authorized to manage parent-child relationships outside your permitted branch");
                }

                // Both LINK and UNLINK are permitted. Existing relationship integrity checks will execute in FamilyTreeService.

                return;
            }

            case FamilyLinkRelation.HUSBAND:
            case FamilyLinkRelation.WIFE: {
                const firstIsSelf = familyMember._id.equals(self._id);
                const secondIsSelf = relatedMember._id.equals(self._id);

                // One participating node must be the authenticated user's linked node.
                if (!firstIsSelf && !secondIsSelf) {
                    throw new Error("Not authorized to manage spouse relationships of other members");
                }

                const spouse = firstIsSelf ? relatedMember : familyMember;
                if (spouse.linkedUserId || spouse.relation === "SELF") {
                    throw new Error("Not authorized to modify this spouse relationship");
                }

                // Existing reciprocal spouse only. Do not allow claiming unrelated nodes.
                if (!this.isDirectSpouse(self, spouse)) {
                    throw new Error("Not authorized to manage this spouse relationship");
                }

                // Allow removal of the existing spouse link. Access will be recalculated after unlinking.

                return;
            }

            case FamilyLinkRelation.BROTHER:
            case FamilyLinkRelation.SISTER: {
                throw new Error("Not authorized to manage sibling relationships");
            }

            default: {

                throw new Error("Not authorized to manage this relationship");
            }
        }
    }

    static async assertCanRestoreBranchMember(context: FamilyTreeActorContext, target: IFamilyMember, session: ClientSession): Promise<void> {
        if (context.source !== "CUSTOMER_SELF" || context.actorId === context.ownerId) {
            throw new Error("Not authorized to restore this branch member");
        }

        const self = await this.getLinkedMember(context, session);

        // Target must belong to the same family tree.
        if (!target.ownerId.equals(self.ownerId)) {
            throw new Error("Not authorized to restore this member");
        }

        // Only deleted members can be restored.
        if (!target.isDeleted) {
            throw new Error("Family member is not deleted");
        }

        // Protect SELF and other registered users.
        if (target._id.equals(self._id) || target.relation === "SELF" || target.linkedUserId) {
            throw new Error("Not authorized to restore this member");
        }

        const isOwnChild = Boolean(target.fatherId?.equals(self._id)) || Boolean(target.motherId?.equals(self._id));
        // Verify preserved reciprocal spouse references.
        const isOwnSpouse = self.spouseIds.some((id) => id.equals(target._id)) && target.spouseIds.some((id) => id.equals(self._id));

        // Only own spouse or direct children.
        if (!isOwnChild && !isOwnSpouse) {
            throw new Error("Not authorized to restore members outside your permitted branch");
        }

        // Only restore members personally deleted by the authenticated invited user.
        if (!target.deletedBy || !target.deletedBy.equals(new Types.ObjectId(context.actorId))) {
            throw new Error("Not authorized to restore a member deleted by another user");
        }
    }

    static async assertOwnerOnly(context: FamilyTreeActorContext): Promise<void> {
        if (!Types.ObjectId.isValid(context.actorId) || !Types.ObjectId.isValid(context.ownerId)) {
            throw new Error("Invalid family tree access");
        }

        // Original family-tree owner.
        if (context.actorId === context.ownerId) {
            return;
        }

        // Admin / Coordinator permissions must already have been verified by the existing access resolver.
        if (this.isPrivilegedContext(context)) {
            return;
        }

        throw new Error("Not authorized to perform this operation");
    }
}
