import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { FamilyMember } from "../models/family-member.model.js";
import { Booking } from "../models/booking.model.js";
import { FamilyTreeAccessRequest } from "../models/family-tree-access-request.model.js";
import { Role } from "../types/rbac.js";

interface ResolveTreeOwnerParams {
  actorId: string;
  actorRole?: string;
  requestedOwnerId?: string;
  allowSharedGraph?: boolean;
}

export interface ResolvedFamilyTreeAccess {
  ownerId: string;
  sharedCustomerId?: string;
  bookingId?: string;
  bookingReference?: string;
}

export const resolveFamilyTreeOwnerId = async ({ actorId, actorRole, requestedOwnerId, allowSharedGraph = false }: ResolveTreeOwnerParams): Promise<ResolvedFamilyTreeAccess> => {
  if (!Types.ObjectId.isValid(actorId)) { throw new Error("Invalid authenticated user ID"); }

  const normalizedActorRole = actorRole?.trim().toUpperCase();

  if (!requestedOwnerId) {
    if (normalizedActorRole !== Role.USER) throw new Error("Family tree owner is required");
    return { ownerId: actorId };
  }

  if (!Types.ObjectId.isValid(requestedOwnerId)) { throw new Error("Invalid family tree owner ID"); }

  if (requestedOwnerId === actorId && normalizedActorRole === Role.USER) { return { ownerId: actorId }; }

  if (normalizedActorRole !== Role.ADMIN && normalizedActorRole !== Role.COORDINATOR) { throw new Error("You are not authorized to manage this family tree"); }

  const targetUser = await User.findOne({ _id: new Types.ObjectId(requestedOwnerId), isActive: true, role: Role.USER }).select("_id").lean();

  if (!targetUser) { throw new Error("Family tree owner not found"); }

  const isAdmin = normalizedActorRole === Role.ADMIN;
  // Preserve existing admin mutation semantics.
  if (isAdmin && !allowSharedGraph) return { ownerId: targetUser._id.toString() };

  const activeBooking = isAdmin ? null : await Booking.findOne({
    userId: targetUser._id,
    isDeleted: false,
    status: "IN_PROGRESS",
    "assignment.status": "ACCEPTED",
    "assignment.assignedCoordinatorId": new Types.ObjectId(actorId),
  }).select("_id bookingReference").sort({ scheduledAt: -1, createdAt: -1 }).lean();

  if (!isAdmin && !activeBooking) {
    throw new Error("You are not authorized to manage this user's family tree");
  }

  const linkedMember = await FamilyMember.findOne({
    linkedUserId: targetUser._id,
    ownerId: { $ne: targetUser._id },
  }).select("ownerId isDeleted").lean();

  if (linkedMember && (linkedMember.isDeleted || !allowSharedGraph)) {
    throw new Error("Not authorized to manage this shared family tree through a joined member booking");
  }

  // An approved request alone does not grant access to another person's tree.
  if (allowSharedGraph && !linkedMember) {
    const approvedRequest = await FamilyTreeAccessRequest.exists({
      requesterId: targetUser._id,
      type: "JOIN_REQUEST",
      status: "APPROVED",
    });
    if (approvedRequest) {
      throw new Error("Approved family tree request has no active member linkage");
    }
  }

  return {
    ownerId: linkedMember ? linkedMember.ownerId.toString() : targetUser._id.toString(),
    ...(linkedMember && { sharedCustomerId: targetUser._id.toString() }),
    ...(activeBooking && { bookingId: activeBooking._id.toString() }),
    ...(activeBooking?.bookingReference && { bookingReference: activeBooking.bookingReference }),
  };
};
