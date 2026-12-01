import { Types } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";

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

        const members = await FamilyMember.find({
            ownerId: new Types.ObjectId(context.ownerId),
            isDeleted: false,
        })
            .select("_id ownerId relation linkedUserId " + "fatherId motherId spouseIds")
            .lean();

        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));

        const self = context.selfMemberId ? memberMap.get(context.selfMemberId) : undefined;

        // Validate the permission context.
        if (context.type === "OWNER" && context.actorId !== context.ownerId) {
            throw new Error("Not authorized to access this family tree");
        }

        if (context.type === "MEMBER" &&
            (!self || self.linkedUserId?.toString() !== context.actorId)
        ) {
            throw new Error("Not authorized to access this family tree");
        }

        // Identify members with surviving children.
        const membersWithChildren = new Set<string>();

        // Identify members referenced as spouses.
        const membersWithIncomingSpouseLinks = new Set<string>();

        // Identify confirmed full-sibling groups.
        const parentPairCounts = new Map<string, number>();

        for (const member of members) {
            if (member.fatherId) {
                membersWithChildren.add(member.fatherId.toString());
            }

            if (member.motherId) {
                membersWithChildren.add(member.motherId.toString());
            }

            for (const spouseId of member.spouseIds ?? []) {
                membersWithIncomingSpouseLinks.add(spouseId.toString());
            }

            if (member.fatherId && member.motherId) {
                const pairKey = `${member.fatherId}:${member.motherId}`;
                parentPairCounts.set(pairKey, (parentPairCounts.get(pairKey) ?? 0) + 1);
            }
        }

        // Identify parents protected by the confirmed full-sibling deletion rule.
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

        const editableSpouses = new Set<string>();
        const editableChildren = new Set<string>();

        if (context.type === "MEMBER" && self) {
            const selfId = self._id.toString();

            for (const member of members) {
                const memberId = member._id.toString();

                if (memberId === selfId || member.linkedUserId) {
                    continue;
                }

                const isSpouse = (self.spouseIds ?? []).some((id) => id.toString() === memberId) && (member.spouseIds ?? []).some((id) => id.toString() === selfId);
                const isChild = member.fatherId?.toString() === selfId || member.motherId?.toString() === selfId;

                if (isSpouse) {
                    editableSpouses.add(memberId);
                }

                if (isChild) {
                    editableChildren.add(memberId);
                }
            }
        }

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

            // Shared user's own linked member.
            const isSelf = memberId === context.selfMemberId;
            if (isSelf) {
                permissionsMap.set(memberId, {
                    canView: true,
                    canEdit: true,
                    canDelete: false,
                    canAddRelative: true,
                    canLink: true,
                    canUnlink: false,
                    canRestore: false,
                });

                continue;
            }

            // Another registered user's claimed node.
            if (member.linkedUserId) {
                permissionsMap.set(memberId, { ...this.emptyPermissions(), canView: true });
                continue;
            }

            const isSpouse = editableSpouses.has(memberId);
            const isChild = editableChildren.has(memberId);
            const hasChildren = membersWithChildren.has(memberId);
            const hasSpouseLinks = (member.spouseIds ?? []).length > 0 || membersWithIncomingSpouseLinks.has(memberId);
            const canDelete = isChild && member.relation !== "SELF" && !hasChildren && !hasSpouseLinks && !protectedParents.has(memberId);

            // Unlinking is potentially available between an editable spouse and child.
            const canUnlink = (isSpouse && editableChildren.size > 0) || (isChild && editableSpouses.size > 0);

            permissionsMap.set(memberId, {
                canView: true,
                canEdit: isSpouse || isChild,
                canDelete,
                canAddRelative: false,
                canLink: isSpouse || isChild,
                canUnlink,
                canRestore: false,
            });
        }
        return permissionsMap;
    }
}