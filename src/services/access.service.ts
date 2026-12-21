import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { FamilyMember } from "../models/family-member.model.js";
import { Booking } from "../models/booking.model.js";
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

  if (normalizedActorRole === Role.ADMIN) { return { ownerId: targetUser._id.toString() }; }

  const activeBooking = await Booking.findOne({
    userId: new Types.ObjectId(requestedOwnerId),
    isDeleted: false,
    status: "IN_PROGRESS",
    "assignment.status": "ACCEPTED",
    "assignment.assignedCoordinatorId": new Types.ObjectId(actorId),
  }).select("_id bookingReference").sort({ scheduledAt: -1, createdAt: -1 }).lean();

  if (!activeBooking) { throw new Error("You are not authorized to manage this user's family tree"); }

  // Authorize against the booking customer before resolving any shared tree.
  const linkedMember = await FamilyMember.findOne({
    linkedUserId: targetUser._id,
    ownerId: { $ne: targetUser._id },
  }).select("ownerId isDeleted").lean();

  console.log("[FAMILY_TREE_ACCESS]", {
  actorId,
  actorRole: normalizedActorRole,
  requestedOwnerId,
  allowSharedGraph,
  targetUserId: targetUser._id.toString(),
  bookingId: activeBooking._id.toString(),
  linkedMember,
  resolvedOwnerId: linkedMember
    ? linkedMember.ownerId.toString()
    : targetUser._id.toString(),
});

  if (allowSharedGraph) {
    console.info("family-tree.coordinator.resolve.v2", {
      bookingAuthorized: true,
      linkedMemberFound: Boolean(linkedMember),
      linkedMemberDeleted: linkedMember?.isDeleted === true,
    });
  }

  if (linkedMember && (linkedMember.isDeleted || !allowSharedGraph)) {
    throw new Error("Not authorized to manage this shared family tree through a joined member booking");
  }

  return {
    ownerId: linkedMember ? linkedMember.ownerId.toString() : targetUser._id.toString(),
    ...(linkedMember && { sharedCustomerId: targetUser._id.toString() }),
    bookingId: activeBooking._id.toString(),
    ...(activeBooking.bookingReference && { bookingReference: activeBooking.bookingReference }),
  };
};
