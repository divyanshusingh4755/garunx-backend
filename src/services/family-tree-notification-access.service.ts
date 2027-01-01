import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { FamilyTreeAccessRequest } from "../models/family-tree-access-request.model.js";
import { FamilyMember } from "../models/family-member.model.js";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { accessCodePolicy, familyTreeEmailContent } from "../utils/familyTreeEmail.js";
import { persistExternalEmail } from "./external-notification-delivery.service.js";
import { EmailService } from "../utils/sendEmail.js";

const activeUser = { role: Role.USER, isActive: true, isOtpVerified: true };
const externalEnabled = () => process.env.FAMILY_TREE_EXTERNAL_INVITATION_EMAIL_ENABLED === "true";
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const loadAccessRequest = (requestId: string) =>
  FamilyTreeAccessRequest.findById(requestId)
    .select(
      "treeOwnerId familyMemberId requesterId type status invitationExpiresAt invitedEmail invitedPhoneNumber createdAt",
    )
    .lean();
type AccessRequest = NonNullable<Awaited<ReturnType<typeof loadAccessRequest>>>;

export async function currentAccessState(request: AccessRequest, type: string, status: string) {
  if (request.type !== type || request.status !== status) return false;
  if (!(await User.exists({ _id: request.treeOwnerId, ...activeUser }))) return false;
  if (request.requesterId && request.requesterId.toString() === request.treeOwnerId.toString())
    return false;
  if (
    type === "INVITATION" &&
    status === "PENDING" &&
    (!request.invitationExpiresAt || request.invitationExpiresAt.getTime() <= Date.now())
  )
    return false;
  if (status === "REJECTED") return true;
  if (!request.familyMemberId) return type === "JOIN_REQUEST" && status === "PENDING";
  if (status === "APPROVED" && !request.requesterId) return false;
  const linkedUserId = status === "APPROVED" ? request.requesterId : null;
  return Boolean(
    await FamilyMember.exists({
      _id: request.familyMemberId,
      ownerId: request.treeOwnerId,
      isDeleted: false,
      ...(linkedUserId ? { linkedUserId } : { linkedUserId: null }),
    }),
  );
}

export async function findInvitationRecipient(request: AccessRequest) {
  // Match only explicitly supplied contacts; when both exist require the same account.
  if (!request.invitedEmail && !request.invitedPhoneNumber) return null;
  const contact = {
    ...(request.invitedEmail ? { email: request.invitedEmail, isEmailVerified: true } : {}),
    ...(request.invitedPhoneNumber
      ? { phoneNumber: request.invitedPhoneNumber, verifiedPhoneNumber: request.invitedPhoneNumber }
      : {}),
  };
  return User.findOne({ ...activeUser, ...contact, _id: { $ne: request.treeOwnerId } })
    .select("_id email")
    .lean();
}

export async function accessRecipient(
  request: AccessRequest,
  target: "owner" | "requester" | "invitee",
) {
  if (target === "invitee") return findInvitationRecipient(request);
  const id = target === "owner" ? request.treeOwnerId : request.requesterId;
  if (!id) return null;
  return User.findOne({ _id: id, ...activeUser })
    .select("_id email")
    .lean();
}

async function isFamilyTreeNotificationEligible(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  role: Role,
  email?: string,
) {
  if (role !== Role.USER || !referenceId || !Types.ObjectId.isValid(referenceId)) return false;
  const recipient = await User.exists({
    _id: recipientId,
    ...(email !== undefined && { email, isEmailVerified: true }),
    ...activeUser,
  });
  if (!recipient) return false;
  if (code.startsWith("FAMILY_TREE_MEMBER_")) {
    return Boolean(
      await FamilyMember.exists({
        _id: referenceId,
        ownerId: recipientId,
        isDeleted: code === "FAMILY_TREE_MEMBER_DELETED",
      }),
    );
  }
  const policy = accessCodePolicy(code);
  if (!policy) return false;
  const request = await loadAccessRequest(referenceId);
  if (!request || !(await currentAccessState(request, policy.type, policy.status))) return false;
  const current = await accessRecipient(request, policy.target);
  return (
    current?._id.toString() === recipientId && (email === undefined || current.email === email)
  );
}

export function isFamilyTreeEmailEligible(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  email: string,
  role: Role,
) {
  return isFamilyTreeNotificationEligible(code, referenceId, recipientId, role, email);
}

export function isFamilyTreePushEligible(
  code: string,
  referenceId: string | undefined,
  recipientId: string,
  role: Role,
) {
  return isFamilyTreeNotificationEligible(code, referenceId, recipientId, role);
}

// Only unmatched external addresses; existing inactive/unverified accounts are never bypassed.
async function externalAddress(request: AccessRequest) {
  if (!externalEnabled() || !(await currentAccessState(request, "INVITATION", "PENDING")))
    return null;
  const to = request.invitedEmail?.trim().toLowerCase();
  if (
    request.invitedPhoneNumber ||
    !to ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to) ||
    to.length > 254
  )
    return null;
  if (await User.exists({ email: to })) return null;
  // Limit external invite mail to the first 10 invitations per owner in the preceding rolling day.
  // Count older requests, not job attempts; avoid changing invitation creation/access behavior.
  const created = new Date(request.createdAt);
  const cutoff = new Date(created.getTime() - 86400000);
  const previous = await FamilyTreeAccessRequest.countDocuments({
    treeOwnerId: request.treeOwnerId,
    type: "INVITATION",
    createdAt: { $gte: cutoff, $lte: created },
    $or: [{ createdAt: { $lt: created } }, { _id: { $lt: request._id } }],
  });
  return previous < 10 ? to : null;
}

export async function queueExternalInvitation(request: AccessRequest) {
  const to = await externalAddress(request);
  if (!to) return;
  const requestId = request._id.toString();
  await persistExternalEmail("family-invite-" + requestId, requestId, {
    kind: "family-tree-invitation",
    requestId,
    recipientHash: digest(to),
  });
}
export async function deliverExternalInvitation(data: {
  requestId: string;
  recipientHash: string;
}) {
  if (!externalEnabled() || !Types.ObjectId.isValid(data.requestId)) return { skipped: true };
  const request = await loadAccessRequest(data.requestId);
  const to = request && (await externalAddress(request));
  if (!to || digest(to) !== data.recipientHash) return { skipped: true };
  const content = familyTreeEmailContent("FAMILY_TREE_INVITATION_RECEIVED")!;
  const result = await EmailService.sendExternalEmail(to, content.title, content);
  return { messageId: result.messageId };
}
