import { Types } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { User } from "../models/user.model.js";

export interface CustomerFamilyTreeAccess {
    type: "OWNER" | "MEMBER" | "NONE";
    actorId: string;
    ownerId: string;
    selfMemberId: string | null;
    hasFamilyTree: boolean;
    canManageAllMembers: boolean;
}

export async function resolveCustomerFamilyTreeAccess(actorId: string): Promise<CustomerFamilyTreeAccess> {
    if (!Types.ObjectId.isValid(actorId)) {
        throw new Error("Unauthorized");
    }

    const actorObjectId = new Types.ObjectId(actorId);

    const actor = await User.findOne({
        _id: actorObjectId,
        isActive: true,
        isOtpVerified: true,
    })
        .select("_id")
        .lean();

    if (!actor) {
        throw new Error("Verified active account required");
    }

    const normalizedActorId = actor._id.toString();

    // Check whether the user has joined another owner's family tree.
    const linkedMember = await FamilyMember.findOne({
        linkedUserId: actor._id,
        ownerId: { $ne: actor._id },
    })
        .select("_id ownerId isDeleted")
        .lean();

    if (linkedMember?.isDeleted) {
        throw new Error("Not authorized to access a deleted linked family member");
    }

    if (linkedMember) {
        return {
            type: "MEMBER",
            actorId: normalizedActorId,
            ownerId: linkedMember.ownerId.toString(),
            selfMemberId: linkedMember._id.toString(),
            hasFamilyTree: true,
            canManageAllMembers: false,
        };
    }

    // Check whether the user owns a family tree.
    const selfMember = await FamilyMember.findOne({
        ownerId: actor._id,
        relation: "SELF",
        isDeleted: false,
    })
        .select("_id")
        .lean();

    if (selfMember) {
        return {
            type: "OWNER",
            actorId: normalizedActorId,
            ownerId: normalizedActorId,
            selfMemberId: selfMember._id.toString(),
            hasFamilyTree: true,
            canManageAllMembers: true,
        };
    }

    // Handle existing trees without a valid SELF member without misclassifying them as new trees.
    const existingTree = await FamilyMember.exists({ ownerId: actor._id, isDeleted: false });

    if (existingTree) {
        return {
            type: "OWNER",
            actorId: normalizedActorId,
            ownerId: normalizedActorId,
            selfMemberId: null,
            hasFamilyTree: true,
            canManageAllMembers: true,
        };
    }

    return {
        type: "NONE",
        actorId: normalizedActorId,
        ownerId: normalizedActorId,
        selfMemberId: null,
        hasFamilyTree: false,
        canManageAllMembers: false,
    };
}