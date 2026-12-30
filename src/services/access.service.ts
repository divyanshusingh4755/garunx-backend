import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { FamilyMember } from "../models/family-member.model.js";
import { Booking } from "../models/booking.model.js";
import { FamilyTreeAccessRequest } from "../models/family-tree-access-request.model.js";
import { Role } from "../types/rbac.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";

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

export const resolveFamilyTreeOwnerId = async ({
  actorId,
  actorRole,
  requestedOwnerId,
  allowSharedGraph = false,
}: ResolveTreeOwnerParams): Promise<ResolvedFamilyTreeAccess> => {
  if (!Types.ObjectId.isValid(actorId)) {
    throw new Error("Invalid authenticated user ID");
  }

  const normalizedActorRole = actorRole?.trim().toUpperCase();

  if (!requestedOwnerId) {
    if (normalizedActorRole !== Role.USER) {
      throw new Error("Family tree owner is required");
    }

    return { ownerId: actorId };
  }

  if (!Types.ObjectId.isValid(requestedOwnerId)) {
    throw new Error("Invalid family tree owner ID");
  }

  if (requestedOwnerId === actorId && normalizedActorRole === Role.USER) {
    return { ownerId: actorId };
  }

  if (normalizedActorRole !== Role.ADMIN && normalizedActorRole !== Role.COORDINATOR) {
    throw new Error("You are not authorized to manage this family tree");
  }

  const targetUser = await User.findOne({
    _id: new Types.ObjectId(requestedOwnerId),
    isActive: true,
    role: Role.USER,
  })
    .select("_id")
    .lean();

  if (!targetUser) {
    throw new Error("Family tree owner not found");
  }

  const targetUserId = targetUser._id.toString();

  const bookingContext: { bookingId?: string; bookingReference?: string } = {};

  // Validate Coordinator authorization first.
  if (normalizedActorRole === Role.COORDINATOR) {
    const coordinator = await User.exists({
      _id: new Types.ObjectId(actorId),
      role: Role.COORDINATOR,
      isActive: true,
      isOtpVerified: true,
    });
    if (!coordinator) throw new Error("Not authorized: Coordinator account is no longer active");
    const activeBooking = await Booking.findOne({
      userId: targetUser._id,
      isDeleted: false,
      status: "IN_PROGRESS",
      "assignment.status": "ACCEPTED",
      "assignment.assignedCoordinatorId": new Types.ObjectId(actorId),
    })
      .select("_id bookingReference")
      .sort({ scheduledAt: -1, createdAt: -1 })
      .lean();

    if (!activeBooking) {
      throw new Error("You are not authorized to manage this user's family tree");
    }

    bookingContext.bookingId = activeBooking._id.toString();
    if (activeBooking.bookingReference) {
      bookingContext.bookingReference = activeBooking.bookingReference;
    }
  }

  // Use the existing customer access resolver for reads.
  if (allowSharedGraph) {
    const customerAccess = await resolveCustomerFamilyTreeAccess(targetUserId);

    return {
      ownerId: customerAccess.ownerId,
      ...(customerAccess.type === "MEMBER" && { sharedCustomerId: targetUserId }),
      ...bookingContext,
    };
  }

  // Preserve existing Admin mutation behavior.
  if (normalizedActorRole === Role.ADMIN) {
    return { ownerId: targetUserId };
  }

  // Preserve existing Coordinator mutation restrictions.
  const linkedMember = await FamilyMember.findOne({
    linkedUserId: targetUser._id,
    ownerId: { $ne: targetUser._id },
  })
    .select("_id")
    .lean();

  if (linkedMember) {
    throw new Error(
      "Not authorized to manage this shared family tree through a joined member booking",
    );
  }

  return {
    ownerId: targetUserId,
    ...bookingContext,
  };
};
