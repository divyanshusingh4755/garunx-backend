import { Types } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { Gender } from "../types/enums.js";

export interface FamilyTreeNodePermissions {
    canView: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canAddRelative: boolean;
    canLink: boolean;
    canUnlink: boolean;
    canRestore: boolean;
}

export interface FamilyTreePermissionContext {
    type: "OWNER" | "MEMBER" | "NONE";
    actorId: string;
    ownerId: string;
    selfMemberId: string | null;
}

export class FamilyTreePermissionsService {

    static emptyPermissions(): FamilyTreeNodePermissions {
        return {
            canView: false,
            canEdit: false,
            canDelete: false,
            canAddRelative: false,
            canLink: false,
            canUnlink: false,
            canRestore: false,
        };
    }

    static async getNodePermissions(context: FamilyTreePermissionContext): Promise<Map<string, FamilyTreeNodePermissions>> {

        const permissionsMap = new Map<string, FamilyTreeNodePermissions>();
        if (context.type === "NONE") {
            return permissionsMap;
        }

        if (!Types.ObjectId.isValid(context.actorId) || !Types.ObjectId.isValid(context.ownerId)) {
            throw new Error("Invalid family tree access");
        }

        const members = await FamilyMember.find({ ownerId: new Types.ObjectId(context.ownerId), isDeleted: false })
            .select("_id ownerId relation gender linkedUserId " + "fatherId motherId spouseIds")
            .lean();

        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));

        const self = context.selfMemberId ? memberMap.get(context.selfMemberId) : undefined;
        // Validate owner access.
        if (context.type === "OWNER" && context.actorId !== context.ownerId) {
            throw new Error("Not authorized to access this family tree");
        }

        // Validate invited member access.
        if (context.type === "MEMBER" && (!self || self.linkedUserId?.toString() !== context.actorId)) {
            throw new Error("Not authorized to access this family tree");
        }

        // 1. Build relationship indexes.
        const membersWithChildren = new Set<string>();
        const incomingSpouseMap = new Map<string, Set<string>>();
        const parentPairCounts = new Map<string, number>();

        for (const member of members) {
            const memberId = member._id.toString();
            if (member.fatherId) {
                membersWithChildren.add(member.fatherId.toString());
            }

            if (member.motherId) {
                membersWithChildren.add(member.motherId.toString());
            }

            for (const spouseId of member.spouseIds ?? []) {
                const id = spouseId.toString();
                const incoming = incomingSpouseMap.get(id) ?? new Set<string>();
                incoming.add(memberId);
                incomingSpouseMap.set(id, incoming);
            }

            if (member.fatherId && member.motherId) {
                const pairKey = `${member.fatherId}:${member.motherId}`;
                parentPairCounts.set(pairKey, (parentPairCounts.get(pairKey) ?? 0) + 1);
            }
        }

        // 2. Identify protected parents.
        const protectedParents = new Set<string>();

        for (const [pairKey, count] of parentPairCounts) {
            if (count >= 2) {
                const [fatherId, motherId] = pairKey.split(":");
                if (fatherId && motherId) {
                    protectedParents.add(fatherId);
                    protectedParents.add(motherId);
                }
            }
        }

        // 3. Identify the invited user's branch.
        const editableSpouses = new Set<string>();
        const editableChildren = new Set<string>();

        if (context.type === "MEMBER" && self) {
            const selfId = self._id.toString();
            const selfSpouseIds = new Set((self.spouseIds ?? []).map((id) => id.toString()));

            for (const member of members) {
                const memberId = member._id.toString();
                if (memberId === selfId || member.linkedUserId || member.relation === "SELF") {
                    continue;
                }

                const isSpouse = selfSpouseIds.has(memberId) && (member.spouseIds ?? []).some((id) => id.toString() === selfId);
                const isChild = member.fatherId?.toString() === selfId || member.motherId?.toString() === selfId;
                if (isSpouse) {
                    editableSpouses.add(memberId);
                }

                if (isChild) {
                    editableChildren.add(memberId);
                }
            }
        }

        // 4. Identify available relationship actions.
        const linkableMembers = new Set<string>();
        const unlinkableMembers = new Set<string>();

        if (context.type === "MEMBER" && self) {
            const selfId = self._id.toString();
            // Existing reciprocal spouse relationships may be unlinked.
            for (const spouseId of editableSpouses) {
                unlinkableMembers.add(selfId);
                unlinkableMembers.add(spouseId);
            }

            const eligibleParentIds = new Set([selfId, ...editableSpouses]);

            for (const childId of editableChildren) {
                const child = memberMap.get(childId);

                if (!child) {
                    continue;
                }

                const fatherId = child.fatherId?.toString();
                const motherId = child.motherId?.toString();
                const pairKey = fatherId && motherId ? `${fatherId}:${motherId}` : null;
                const hasConfirmedFullSiblings = pairKey !== null && (parentPairCounts.get(pairKey) ?? 0) >= 2;

                for (const parentId of eligibleParentIds) {
                    if (parentId === childId) {
                        continue;
                    }

                    const parent = memberMap.get(parentId);

                    if (!parent) {
                        continue;
                    }

                    const isExistingParent = fatherId === parentId || motherId === parentId;

                    // Existing parent relationship.
                    if (isExistingParent) {
                        if (!hasConfirmedFullSiblings) {
                            unlinkableMembers.add(parentId);
                            unlinkableMembers.add(childId);
                        }

                        continue;
                    }

                    // A missing father or mother relationship can potentially be established.
                    const canLinkAsFather = parent.gender === Gender.MALE && !fatherId;
                    const canLinkAsMother = parent.gender === Gender.FEMALE && !motherId;
                    if (canLinkAsFather || canLinkAsMother) {
                        linkableMembers.add(parentId);
                        linkableMembers.add(childId);
                    }
                }
            }
        }

        // 5. Calculate permissions for every member.
        for (const member of members) {
            const memberId = member._id.toString();
            // Original family tree owner.
            if (context.type === "OWNER") {
                permissionsMap.set(memberId, {
                    canView: true,
                    canEdit: true,
                    canDelete: member.relation !== "SELF" && !protectedParents.has(memberId),
                    canAddRelative: true,
                    canLink: true,
                    canUnlink: true,
                    canRestore: false,
                });

                continue;
            }

            // Invited user's own linked member.
            if (memberId === context.selfMemberId) {
                permissionsMap.set(memberId, {
                    canView: true,
                    canEdit: true,
                    canDelete: false,
                    canAddRelative: true,
                    canLink: linkableMembers.has(memberId),
                    canUnlink: unlinkableMembers.has(memberId),
                    canRestore: false,
                });

                continue;
            }

            // Protect the original owner's SELF and other registered users' linked members.
            if (member.linkedUserId || member.relation === "SELF") {
                permissionsMap.set(memberId, { ...this.emptyPermissions(), canView: true });
                continue;
            }

            const isSpouse = editableSpouses.has(memberId);
            const isChild = editableChildren.has(memberId);

            // All unrelated members are view-only.
            if (!isSpouse && !isChild) {
                permissionsMap.set(memberId, { ...this.emptyPermissions(), canView: true });
                continue;
            }

            const hasChildren = membersWithChildren.has(memberId);
            const hasRestrictedSpouseLinks = (member.spouseIds ?? []).some((spouseId) => !isSpouse || spouseId.toString() !== context.selfMemberId);
            const incomingSpouseIds = incomingSpouseMap.get(memberId) ?? new Set<string>();
            const hasRestrictedIncomingSpouseLinks = [...incomingSpouseIds].some((spouseId) => !isSpouse || spouseId !== context.selfMemberId);
            const hasExternalParentLinks = isSpouse && Boolean(member.fatherId || member.motherId);
            const canDelete = (isSpouse || isChild) && !hasChildren && !hasRestrictedSpouseLinks && !hasRestrictedIncomingSpouseLinks && !hasExternalParentLinks && !protectedParents.has(memberId);

            permissionsMap.set(memberId, {
                canView: true,
                canEdit: true,
                canDelete,
                canAddRelative: false,
                canLink: linkableMembers.has(memberId),
                canUnlink: unlinkableMembers.has(memberId),
                canRestore: false,
            });
        }

        return permissionsMap;
    }
}