import { Role } from "../types/rbac.js";
import { User } from "../models/user.model.js";
import { Booking } from "../models/booking.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { FamilyResearchNotificationService } from "./family-research-notification.service.js";
import { HttpError } from "../utils/httpError.js";
import mongoose, { Types } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { FamilyTreeActivity, } from "../models/family-tree-activity.model.js";
import { FamilyEdgeType, FamilyLinkRelation, FamilyRelation, Gender, MemberLifeStatus, } from "../types/enums.js";
import { OutboxService } from "./outbox.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { CACHE_TTL_SECONDS } from "../cache/constants.js";
import { deriveRelationships } from "../utils/family-relationships.js";
import { checkFamilyTreeIntegrity } from "../utils/family-tree-integrity.js";
import { FamilyTreeMemberAccessService } from "./family-tree-member-access.service.js";
import { resolveCustomerFamilyTreeAccess } from "./resolve-customer-family-tree-access.service.js";
import { FamilyTreePermissionsService } from "./family-tree-permissions.service.js";
import { escapeCsv } from "../utils/csv.js";
const FAMILY_MEMBER_POPULATE_SELECT = "fullName relation gender dob lifeStatus dateOfDeath profileImage";
const AUDITABLE_FIELDS = [
    "fullName",
    "gender",
    "dob",
    "lifeStatus",
    "dateOfDeath",
    "nativeVillage",
    "state",
    "district",
    "caste",
    "gotra",
    "designatedPandit",
    "visitors",
    "profileImage",
    "notes",
];
class FamilyTreeService {
    static async buildActivitySearchFilter(baseFilter, searchTerm) {
        const normalizedSearchTerm = searchTerm?.trim() ?? "";
        if (!normalizedSearchTerm) {
            return null;
        }
        if (normalizedSearchTerm.length > 120) {
            throw new HttpError(400, "Search term cannot exceed 120 characters");
        }
        const regex = new RegExp(this.escapeRegex(normalizedSearchTerm), "i");
        const enumRegex = new RegExp(this.escapeRegex(normalizedSearchTerm.replace(/\s+/g, "_")), "i");
        // Search fields stored directly in activity documents.
        const searchConditions = [
            {
                action: enumRegex,
            },
            {
                source: enumRegex,
            },
            {
                performedByRole: enumRegex,
            },
            {
                bookingReference: regex,
            },
            {
                reason: regex,
            },
            {
                "changes.field": regex,
            },
        ];
        // Exact ObjectId search.
        if (/^[a-fA-F0-9]{24}$/.test(normalizedSearchTerm)) {
            const objectId = new Types.ObjectId(normalizedSearchTerm);
            searchConditions.push({
                _id: objectId,
            }, {
                familyMemberId: objectId,
            }, {
                performedBy: objectId,
            }, {
                bookingId: objectId,
            });
        }
        // Resolve related document IDs exclusively from
        // the already-authorized activity dataset.
        const [familyMemberIds, performedByIds, bookingIds] = await Promise.all([
            FamilyTreeActivity.distinct("familyMemberId", baseFilter),
            FamilyTreeActivity.distinct("performedBy", baseFilter),
            FamilyTreeActivity.distinct("bookingId", {
                $and: [
                    baseFilter,
                    {
                        bookingId: {
                            $type: "objectId",
                        },
                    },
                ],
            }),
        ]);
        // Search only related records already associated
        // with the authorized activity dataset.
        const [matchingMembers, matchingUsers, matchingBookings] = await Promise.all([
            familyMemberIds.length > 0
                ? FamilyMember.find({
                    _id: {
                        $in: familyMemberIds,
                    },
                    $or: [
                        {
                            fullName: regex,
                        },
                        {
                            relation: enumRegex,
                        },
                    ],
                })
                    .select("_id")
                    .lean()
                : Promise.resolve([]),
            performedByIds.length > 0
                ? User.find({
                    _id: {
                        $in: performedByIds,
                    },
                    $or: [
                        {
                            fullName: regex,
                        },
                        {
                            userReference: regex,
                        },
                        {
                            role: enumRegex,
                        },
                    ],
                })
                    .select("_id")
                    .lean()
                : Promise.resolve([]),
            bookingIds.length > 0
                ? Booking.find({
                    _id: {
                        $in: bookingIds,
                    },
                    $or: [
                        {
                            bookingReference: regex,
                        },
                        {
                            status: enumRegex,
                        },
                    ],
                })
                    .select("_id")
                    .lean()
                : Promise.resolve([]),
        ]);
        if (matchingMembers.length > 0) {
            searchConditions.push({
                familyMemberId: {
                    $in: matchingMembers.map((member) => member._id),
                },
            });
        }
        if (matchingUsers.length > 0) {
            searchConditions.push({
                performedBy: {
                    $in: matchingUsers.map((user) => user._id),
                },
            });
        }
        if (matchingBookings.length > 0) {
            searchConditions.push({
                bookingId: {
                    $in: matchingBookings.map((booking) => booking._id),
                },
            });
        }
        return {
            $or: searchConditions,
        };
    }
    static treeMemberFilter(ownerId) {
        const userId = new Types.ObjectId(ownerId);
        return {
            $or: [{ ownerId: userId }, { treeOwnerIds: userId }],
        };
    }
    static async wouldCreateAncestorCycle(ownerId, childId, proposedParentId, session) {
        const childIdString = childId.toString();
        const pending = [proposedParentId.toString()];
        const visited = new Set();
        while (pending.length > 0) {
            const currentId = pending.pop();
            if (!currentId) {
                continue;
            }
            if (currentId === childIdString) {
                return true;
            }
            if (visited.has(currentId)) {
                continue;
            }
            visited.add(currentId);
            const currentMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(currentId),
                ownerId: new Types.ObjectId(ownerId),
            })
                .select("fatherId motherId")
                .session(session)
                .lean();
            if (!currentMember) {
                throw new Error("Invalid ancestor reference in family tree");
            }
            if (currentMember.fatherId) {
                pending.push(currentMember.fatherId.toString());
            }
            if (currentMember.motherId) {
                pending.push(currentMember.motherId.toString());
            }
        }
        return false;
    }
    static async createRelationshipLinkedActivity(context, newMember, relatedMember, relationship, session) {
        let graphField;
        switch (relationship) {
            case FamilyLinkRelation.FATHER:
                graphField = "fatherId";
                break;
            case FamilyLinkRelation.MOTHER:
                graphField = "motherId";
                break;
            case FamilyLinkRelation.SON:
            case FamilyLinkRelation.DAUGHTER:
                graphField = relatedMember.gender === Gender.MALE ? "fatherId" : "motherId";
                break;
            case FamilyLinkRelation.HUSBAND:
            case FamilyLinkRelation.WIFE:
                graphField = "spouseIds";
                break;
            case FamilyLinkRelation.BROTHER:
            case FamilyLinkRelation.SISTER:
                graphField = "parents";
                break;
            default:
                throw new Error(`Unsupported family relationship: ${relationship}`);
        }
        await FamilyTreeService.createActivity(context, newMember._id, "RELATIONSHIP_LINKED", [
            {
                field: graphField,
                oldValue: null,
                newValue: {
                    relatedMemberId: relatedMember._id.toString(),
                    relatedMemberName: relatedMember.fullName,
                    relationshipToMember: relationship,
                },
            },
        ], session);
    }
    static validateRelationshipLink(newMember, relatedMember, relationship) {
        if (newMember._id.toString() === relatedMember._id.toString()) {
            throw new Error("A family member cannot be related to themselves");
        }
        switch (relationship) {
            case FamilyLinkRelation.FATHER: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.MALE) {
                    throw new Error("A father must have MALE gender");
                }
                break;
            }
            case FamilyLinkRelation.MOTHER: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.FEMALE) {
                    throw new Error("A mother must have FEMALE gender");
                }
                break;
            }
            case FamilyLinkRelation.SON: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.MALE) {
                    throw new Error("A son must have MALE gender");
                }
                if (relatedMember.gender !== Gender.MALE && relatedMember.gender !== Gender.FEMALE) {
                    throw new Error(`${relatedMember.fullName} must have a gender before adding a son`);
                }
                break;
            }
            case FamilyLinkRelation.DAUGHTER: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.FEMALE) {
                    throw new Error("A daughter must have FEMALE gender");
                }
                if (relatedMember.gender !== Gender.MALE && relatedMember.gender !== Gender.FEMALE) {
                    throw new Error(`${relatedMember.fullName} must have a gender before adding a daughter`);
                }
                break;
            }
            case FamilyLinkRelation.HUSBAND: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.MALE) {
                    throw new Error("A husband must have MALE gender");
                }
                break;
            }
            case FamilyLinkRelation.WIFE: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.FEMALE) {
                    throw new Error("A wife must have FEMALE gender");
                }
                break;
            }
            case FamilyLinkRelation.BROTHER: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.MALE) {
                    throw new Error("A brother must have MALE gender");
                }
                break;
            }
            case FamilyLinkRelation.SISTER: {
                if (newMember.gender !== undefined && newMember.gender !== Gender.FEMALE) {
                    throw new Error("A sister must have FEMALE gender");
                }
                break;
            }
            default:
                throw new Error(`Unsupported family relationship: ${relationship}`);
        }
    }
    static async assertCanReplaceDeletedParent(context, child, parentField, session) {
        const existingParentId = child[parentField];
        // No existing parent. Normal linking is allowed.
        if (!existingParentId) {
            return null;
        }
        const parentLabel = parentField === "fatherId" ? "father" : "mother";
        const existingParent = await FamilyMember.findOne({
            _id: existingParentId,
            ownerId: new Types.ObjectId(context.ownerId),
        })
            .select("_id isDeleted")
            .session(session);
        // Do not silently overwrite invalid references.
        if (!existingParent) {
            throw new Error(`Invalid existing ${parentLabel} relationship`);
        }
        // Never overwrite an active parent.
        if (!existingParent.isDeleted) {
            throw new Error(`${child.fullName} already has ${parentLabel} linked`);
        }
        // Replacement is restricted to authorized owners.
        await FamilyTreeMemberAccessService.assertOwnerOnly(context);
        // Preserve existing full-sibling protection.
        await FamilyTreeService.assertFullSiblingParentProtection(context.ownerId, child, session);
        return existingParentId;
    }
    static async linkFamilyRelationship(context, newMember, relatedMember, relationship, session) {
        FamilyTreeService.validateRelationshipLink(newMember, relatedMember, relationship);
        const actorId = new Types.ObjectId(context.actorId);
        switch (relationship) {
            case FamilyLinkRelation.FATHER: {
                const previousFatherId = await FamilyTreeService.assertCanReplaceDeletedParent(context, relatedMember, "fatherId", session);
                const createsCycle = await FamilyTreeService.wouldCreateAncestorCycle(context.ownerId, relatedMember._id, newMember._id, session);
                if (createsCycle) {
                    throw new Error("This father relationship would create a cycle in the family tree");
                }
                relatedMember.fatherId = newMember._id;
                relatedMember.updatedBy = actorId;
                await relatedMember.save({ session });
                if (previousFatherId) {
                    await FamilyTreeService.createActivity(context, relatedMember._id, "RELATIONSHIP_LINKED", [
                        {
                            field: "fatherId",
                            oldValue: previousFatherId.toString(),
                            newValue: newMember._id.toString(),
                        },
                    ], session, {
                        reason: "Deleted father relationship replaced",
                        metadata: {
                            operation: "PARENT_REPLACEMENT",
                            relationship: "FATHER",
                            previousParentId: previousFatherId.toString(),
                            replacementParentId: newMember._id.toString(),
                        },
                    });
                }
                break;
            }
            case FamilyLinkRelation.MOTHER: {
                const previousMotherId = await FamilyTreeService.assertCanReplaceDeletedParent(context, relatedMember, "motherId", session);
                const createsCycle = await FamilyTreeService.wouldCreateAncestorCycle(context.ownerId, relatedMember._id, newMember._id, session);
                if (createsCycle) {
                    throw new Error("This mother relationship would create a cycle in the family tree");
                }
                relatedMember.motherId = newMember._id;
                relatedMember.updatedBy = actorId;
                await relatedMember.save({ session });
                if (previousMotherId) {
                    await FamilyTreeService.createActivity(context, relatedMember._id, "RELATIONSHIP_LINKED", [
                        {
                            field: "motherId",
                            oldValue: previousMotherId.toString(),
                            newValue: newMember._id.toString(),
                        },
                    ], session, {
                        reason: "Deleted mother relationship replaced",
                        metadata: {
                            operation: "PARENT_REPLACEMENT",
                            relationship: "MOTHER",
                            previousParentId: previousMotherId.toString(),
                            replacementParentId: newMember._id.toString(),
                        },
                    });
                }
                break;
            }
            case FamilyLinkRelation.SON:
            case FamilyLinkRelation.DAUGHTER: {
                if (relatedMember.gender === Gender.MALE && newMember.fatherId) {
                    if (newMember.fatherId.toString() === relatedMember._id.toString()) {
                        throw new Error(`${newMember.fullName} is already linked to ${relatedMember.fullName} as father`);
                    }
                    throw new Error(`${newMember.fullName} already has a different father linked`);
                }
                if (relatedMember.gender === Gender.FEMALE && newMember.motherId) {
                    if (newMember.motherId.toString() === relatedMember._id.toString()) {
                        throw new Error(`${newMember.fullName} is already linked to ${relatedMember.fullName} as mother`);
                    }
                    throw new Error(`${newMember.fullName} already has a different mother linked`);
                }
                const createsCycle = await FamilyTreeService.wouldCreateAncestorCycle(context.ownerId, newMember._id, relatedMember._id, session);
                if (createsCycle) {
                    throw new Error("This parent-child relationship would create a cycle in the family tree");
                }
                if (relatedMember.gender === Gender.MALE) {
                    newMember.fatherId = relatedMember._id;
                }
                else if (relatedMember.gender === Gender.FEMALE) {
                    newMember.motherId = relatedMember._id;
                }
                else {
                    throw new Error(`Gender must be specified for ${relatedMember.fullName} before adding a son or daughter`);
                }
                newMember.updatedBy = actorId;
                await newMember.save({ session });
                break;
            }
            case FamilyLinkRelation.HUSBAND:
            case FamilyLinkRelation.WIFE: {
                const newMemberId = newMember._id.toString();
                const relatedMemberId = relatedMember._id.toString();
                const alreadyLinked = newMember.spouseIds.some((id) => id.toString() === relatedMemberId) ||
                    relatedMember.spouseIds.some((id) => id.toString() === newMemberId);
                if (alreadyLinked) {
                    throw new Error("These family members are already linked as spouses");
                }
                newMember.spouseIds.push(relatedMember._id);
                relatedMember.spouseIds.push(newMember._id);
                newMember.updatedBy = actorId;
                relatedMember.updatedBy = actorId;
                await newMember.save({ session });
                await relatedMember.save({ session });
                break;
            }
            case FamilyLinkRelation.BROTHER:
            case FamilyLinkRelation.SISTER: {
                if (!relatedMember.fatherId && !relatedMember.motherId) {
                    throw new Error(`Cannot link sibling because ${relatedMember.fullName} has no parents linked`);
                }
                if (newMember.fatherId &&
                    relatedMember.fatherId &&
                    !newMember.fatherId.equals(relatedMember.fatherId)) {
                    throw new Error(`${newMember.fullName} already has a different father linked`);
                }
                if (newMember.motherId &&
                    relatedMember.motherId &&
                    !newMember.motherId.equals(relatedMember.motherId)) {
                    throw new Error(`${newMember.fullName} already has a different mother linked`);
                }
                if (relatedMember.fatherId) {
                    const fatherCreatesCycle = await FamilyTreeService.wouldCreateAncestorCycle(context.ownerId, newMember._id, relatedMember.fatherId, session);
                    if (fatherCreatesCycle) {
                        throw new Error("Sibling relationship would create a cycle through the father");
                    }
                }
                if (relatedMember.motherId) {
                    const motherCreatesCycle = await FamilyTreeService.wouldCreateAncestorCycle(context.ownerId, newMember._id, relatedMember.motherId, session);
                    if (motherCreatesCycle) {
                        throw new Error("Sibling relationship would create a cycle through the mother");
                    }
                }
                if (relatedMember.fatherId) {
                    newMember.fatherId = relatedMember.fatherId;
                }
                if (relatedMember.motherId) {
                    newMember.motherId = relatedMember.motherId;
                }
                newMember.updatedBy = actorId;
                await newMember.save({ session });
                break;
            }
            default: {
                throw new Error(`Unsupported family relationship: ${relationship}`);
            }
        }
    }
    static async unlinkFamilyRelationship(context, familyMember, relatedMember, relationship, session) {
        const actorId = new Types.ObjectId(context.actorId);
        switch (relationship) {
            case FamilyLinkRelation.FATHER: {
                if (!relatedMember.fatherId ||
                    relatedMember.fatherId.toString() !== familyMember._id.toString()) {
                    throw new Error("The specified father relationship does not exist");
                }
                await FamilyTreeService.assertFullSiblingParentProtection(context.ownerId, relatedMember, session);
                relatedMember.fatherId = null;
                relatedMember.updatedBy = actorId;
                await relatedMember.save({ session });
                break;
            }
            case FamilyLinkRelation.MOTHER: {
                if (!relatedMember.motherId ||
                    relatedMember.motherId.toString() !== familyMember._id.toString()) {
                    throw new Error("The specified mother relationship does not exist");
                }
                await FamilyTreeService.assertFullSiblingParentProtection(context.ownerId, relatedMember, session);
                relatedMember.motherId = null;
                relatedMember.updatedBy = actorId;
                await relatedMember.save({ session });
                break;
            }
            case FamilyLinkRelation.SON:
            case FamilyLinkRelation.DAUGHTER: {
                const relatedMemberId = relatedMember._id.toString();
                let relationshipRemoved = false;
                await FamilyTreeService.assertFullSiblingParentProtection(context.ownerId, familyMember, session);
                if (familyMember.fatherId?.toString() === relatedMemberId) {
                    familyMember.fatherId = null;
                    relationshipRemoved = true;
                }
                else if (familyMember.motherId?.toString() === relatedMemberId) {
                    familyMember.motherId = null;
                    relationshipRemoved = true;
                }
                if (!relationshipRemoved) {
                    throw new Error("The specified parent-child relationship does not exist");
                }
                familyMember.updatedBy = actorId;
                await familyMember.save({ session });
                break;
            }
            case FamilyLinkRelation.HUSBAND:
            case FamilyLinkRelation.WIFE: {
                const familyMemberId = familyMember._id.toString();
                const relatedMemberId = relatedMember._id.toString();
                const familyMemberHasSpouse = familyMember.spouseIds.some((id) => id.toString() === relatedMemberId);
                const relatedMemberHasSpouse = relatedMember.spouseIds.some((id) => id.toString() === familyMemberId);
                if (!familyMemberHasSpouse && !relatedMemberHasSpouse) {
                    throw new Error("The specified spouse relationship does not exist");
                }
                familyMember.spouseIds = familyMember.spouseIds.filter((id) => id.toString() !== relatedMemberId);
                relatedMember.spouseIds = relatedMember.spouseIds.filter((id) => id.toString() !== familyMemberId);
                familyMember.updatedBy = actorId;
                relatedMember.updatedBy = actorId;
                await familyMember.save({ session });
                await relatedMember.save({ session });
                break;
            }
            case FamilyLinkRelation.BROTHER:
            case FamilyLinkRelation.SISTER: {
                throw new Error("Sibling relationships cannot be directly unlinked. Update the underlying parent relationship instead");
            }
            default:
                throw new Error(`Unsupported family relationship: ${relationship}`);
        }
    }
    static async invalidateFamilyTreeCache(ownerId) {
        await Promise.all([
            RedisCacheService.delete(CacheKeys.familyTree(ownerId)),
            RedisCacheService.deleteByPattern(CacheKeys.familyMemberListPattern(ownerId)),
            RedisCacheService.deleteByPattern(CacheKeys.familyMemberDetailPattern(ownerId)),
        ]);
    }
    static async assertFullSiblingParentProtection(ownerId, child, session) {
        if (!child.fatherId || !child.motherId) {
            return;
        }
        const siblingExists = await FamilyMember.exists({
            ownerId: new Types.ObjectId(ownerId),
            _id: { $ne: child._id },
            fatherId: child.fatherId,
            motherId: child.motherId,
            isDeleted: false,
        }).session(session);
        if (siblingExists) {
            throw new Error("Cannot remove a shared parent relationship from confirmed full siblings");
        }
    }
    static validateContext(context) {
        if (!Types.ObjectId.isValid(context.ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        if (!Types.ObjectId.isValid(context.actorId)) {
            throw new Error("Invalid authenticated user ID");
        }
        const role = context.actorRole.trim().toUpperCase();
        if ((role === "COORDINATOR" && context.source !== "COORDINATOR_BOOKING") ||
            (context.source === "COORDINATOR_BOOKING" && role !== "COORDINATOR") ||
            (context.source === "ADMIN_MANUAL" && role !== "ADMIN") ||
            (context.source === "CUSTOMER_SELF" && role !== "USER")) {
            throw new Error("Not authorized: inconsistent family tree actor context");
        }
        if (context.delegatedCustomerId &&
            (!Types.ObjectId.isValid(context.delegatedCustomerId) ||
                context.source !== "COORDINATOR_BOOKING" ||
                context.actorRole !== "COORDINATOR" ||
                !context.bookingId)) {
            throw new Error("Not authorized to delegate family tree operations");
        }
        if (context.bookingId && !Types.ObjectId.isValid(context.bookingId)) {
            throw new Error("Invalid booking ID");
        }
    }
    // Revalidate delegation immediately before a write, independently of cached reads.
    static async assertCurrentDelegation(context) {
        if (context.source !== "COORDINATOR_BOOKING")
            return;
        if (!context.bookingId || !context.delegatedCustomerId) {
            throw new Error("Not authorized to modify family tree without delegated booking access");
        }
        const actor = await User.exists({
            _id: new Types.ObjectId(context.actorId),
            role: Role.COORDINATOR,
            isActive: true,
            isOtpVerified: true,
        });
        if (!actor)
            throw new Error("Not authorized: Coordinator account is no longer active");
        const booking = await Booking.exists({
            _id: new Types.ObjectId(context.bookingId),
            userId: new Types.ObjectId(context.delegatedCustomerId),
            isDeleted: false,
            status: "IN_PROGRESS",
            "assignment.status": "ACCEPTED",
            "assignment.assignedCoordinatorId": new Types.ObjectId(context.actorId),
        });
        if (!booking)
            throw new Error("Not authorized: delegated booking is no longer active");
        const access = await resolveCustomerFamilyTreeAccess(context.delegatedCustomerId);
        if (access.ownerId !== context.ownerId) {
            throw new Error("Not authorized: delegated family tree access has changed");
        }
    }
    static shouldNotifyOwner(context) {
        return (context.actorId !== context.ownerId &&
            (context.source === "COORDINATOR_BOOKING" || context.source === "ADMIN_MANUAL"));
    }
    static escapeRegex(value) {
        return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    static normalizeAuditValue(value) {
        if (value instanceof Types.ObjectId) {
            return value.toString();
        }
        if (value instanceof Date) {
            return value.toISOString();
        }
        if (Array.isArray(value)) {
            return value.map((item) => FamilyTreeService.normalizeAuditValue(item));
        }
        if (value && typeof value === "object") {
            const normalized = {};
            for (const [key, nestedValue] of Object.entries(value)) {
                normalized[key] = FamilyTreeService.normalizeAuditValue(nestedValue);
            }
            return normalized;
        }
        return value ?? null;
    }
    static valuesAreEqual(firstValue, secondValue) {
        return (JSON.stringify(FamilyTreeService.normalizeAuditValue(firstValue)) ===
            JSON.stringify(FamilyTreeService.normalizeAuditValue(secondValue)));
    }
    static buildChanges(existingMember, updateData) {
        const existingObject = existingMember.toObject();
        const changes = [];
        for (const field of AUDITABLE_FIELDS) {
            if (!(field in updateData)) {
                continue;
            }
            const oldValue = existingObject[field];
            const newValue = updateData[field];
            if (FamilyTreeService.valuesAreEqual(oldValue, newValue)) {
                continue;
            }
            changes.push({
                field,
                oldValue: FamilyTreeService.normalizeAuditValue(oldValue),
                newValue: FamilyTreeService.normalizeAuditValue(newValue),
            });
        }
        return changes;
    }
    static async createActivity(context, familyMemberId, action, changes, session, options) {
        await FamilyTreeActivity.create([
            {
                ownerId: new Types.ObjectId(context.ownerId),
                familyMemberId,
                action,
                performedBy: new Types.ObjectId(context.actorId),
                performedByRole: context.actorRole,
                source: context.source,
                ...(context.bookingId && { bookingId: new Types.ObjectId(context.bookingId) }),
                ...(context.bookingReference && { bookingReference: context.bookingReference }),
                changes,
                ...(options?.reason && { reason: options.reason }),
                ...((options?.metadata || context.delegatedCustomerId) && {
                    metadata: {
                        ...options?.metadata,
                        ...(context.delegatedCustomerId && {
                            delegatedCustomerId: context.delegatedCustomerId,
                        }),
                    },
                }),
            },
        ], { session });
    }
    static validateLifeStatus(lifeStatus, dateOfDeath, dob) {
        if (lifeStatus === MemberLifeStatus.ALIVE && dateOfDeath) {
            throw new Error("Date of death cannot be provided for an alive member");
        }
        if (lifeStatus !== MemberLifeStatus.ALIVE && !dateOfDeath) {
            throw new Error("Date of death is required for a deceased family member");
        }
        if (dob && dob.getTime() > Date.now()) {
            throw new Error("DOB cannot be in the future");
        }
        if (dob && dateOfDeath && dateOfDeath < dob) {
            throw new Error("Date of death cannot be before DOB");
        }
    }
    static async populateMember(ownerId, familyMemberId) {
        return FamilyMember.findOne({
            _id: familyMemberId,
            ownerId: new Types.ObjectId(ownerId),
            isDeleted: false,
        })
            .populate({
            path: "fatherId",
            select: FAMILY_MEMBER_POPULATE_SELECT,
            match: { isDeleted: false },
        })
            .populate({
            path: "motherId",
            select: FAMILY_MEMBER_POPULATE_SELECT,
            match: { isDeleted: false },
        })
            .populate({
            path: "spouseIds",
            select: FAMILY_MEMBER_POPULATE_SELECT,
            match: { isDeleted: false },
        })
            .populate("createdBy", "fullName role userReference")
            .populate("updatedBy", "fullName role userReference")
            .lean();
    }
    static async linkRelationship(context, familyMemberId, payload) {
        FamilyTreeService.validateContext(context);
        await FamilyTreeService.assertCurrentDelegation(context);
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        if (!Types.ObjectId.isValid(payload.relatedToMemberId)) {
            throw new Error("Invalid related family member ID");
        }
        if (new Types.ObjectId(familyMemberId).equals(new Types.ObjectId(payload.relatedToMemberId))) {
            throw new Error("A family member cannot be related to themselves");
        }
        const session = await mongoose.startSession();
        session.startTransaction();
        try {
            const ownerId = new Types.ObjectId(context.ownerId);
            const familyMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(familyMemberId),
                ownerId,
                isDeleted: false,
            }).session(session);
            if (!familyMember) {
                throw new Error("Family member not found");
            }
            const relatedMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(payload.relatedToMemberId),
                ownerId,
                isDeleted: false,
            }).session(session);
            if (!relatedMember) {
                throw new Error("Related family member not found");
            }
            // Unified relationship authorization.
            await FamilyTreeMemberAccessService.assertCanManageRelationship(context, familyMember, relatedMember, payload.relationshipToMember, "LINK", session);
            // Existing relationship business logic.
            await FamilyTreeService.linkFamilyRelationship(context, familyMember, relatedMember, payload.relationshipToMember, session);
            // Existing activity logging.
            await FamilyTreeService.createRelationshipLinkedActivity(context, familyMember, relatedMember, payload.relationshipToMember, session);
            await FamilyTreeService.assertCurrentDelegation(context);
            await session.commitTransaction();
            await FamilyTreeService.invalidateFamilyTreeCache(context.ownerId);
            return FamilyTreeService.populateMember(context.ownerId, familyMember._id);
        }
        catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }
            throw error;
        }
        finally {
            await session.endSession();
        }
    }
    static async unlinkRelationship(context, familyMemberId, relatedMemberId, payload) {
        FamilyTreeService.validateContext(context);
        await FamilyTreeService.assertCurrentDelegation(context);
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        if (!Types.ObjectId.isValid(relatedMemberId)) {
            throw new Error("Invalid related member ID");
        }
        if (new Types.ObjectId(familyMemberId).equals(new Types.ObjectId(relatedMemberId))) {
            throw new Error("A family member cannot be related to themselves");
        }
        const session = await mongoose.startSession();
        session.startTransaction();
        try {
            const ownerId = new Types.ObjectId(context.ownerId);
            const familyMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(familyMemberId),
                ownerId,
                isDeleted: false,
            }).session(session);
            if (!familyMember) {
                throw new Error("Family member not found");
            }
            const relatedMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(relatedMemberId),
                ownerId,
                isDeleted: false,
            }).session(session);
            if (!relatedMember) {
                throw new Error("Related family member not found");
            }
            // Unified relationship authorization.
            await FamilyTreeMemberAccessService.assertCanManageRelationship(context, familyMember, relatedMember, payload.relationshipToMember, "UNLINK", session);
            // Existing unlink business logic.
            await FamilyTreeService.unlinkFamilyRelationship(context, familyMember, relatedMember, payload.relationshipToMember, session);
            // Existing activity logging.
            await FamilyTreeService.createActivity(context, familyMember._id, "RELATIONSHIP_UNLINKED", [
                {
                    field: "relationship",
                    oldValue: {
                        relatedMemberId: relatedMember._id.toString(),
                        relatedMemberName: relatedMember.fullName,
                        relationshipToMember: payload.relationshipToMember,
                    },
                    newValue: null,
                },
            ], session);
            await FamilyTreeService.assertCurrentDelegation(context);
            await session.commitTransaction();
            await FamilyTreeService.invalidateFamilyTreeCache(context.ownerId);
            return FamilyTreeService.populateMember(context.ownerId, familyMember._id);
        }
        catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }
            throw error;
        }
        finally {
            await session.endSession();
        }
    }
    static async addFamilyMember(context, payload) {
        FamilyTreeService.validateContext(context);
        await FamilyTreeService.assertCurrentDelegation(context);
        const session = await mongoose.startSession();
        session.startTransaction();
        try {
            const { fullName, relation, relatedToMemberId, relationshipToMember, gender, dob, lifeStatus = MemberLifeStatus.ALIVE, dateOfDeath, nativeVillage, state, district, caste, gotra, designatedPandit, visitors = [], profileImage, notes, } = payload;
            const researchId = payload.researchRequestId;
            if (researchId) {
                if (context.actorRole !== "ADMIN" ||
                    context.source !== "ADMIN_MANUAL" ||
                    !Types.ObjectId.isValid(researchId))
                    throw new HttpError(403, "Invalid research creation access");
                const research = await FamilyResearchRequest.findOne({
                    _id: researchId,
                    treeOwnerId: context.ownerId,
                }).session(session);
                if (!research)
                    throw new HttpError(404, "Research request not found");
                if (research.status === "COMPLETED" && research.resultMemberId) {
                    await session.abortTransaction();
                    return FamilyTreeService.populateMember(context.ownerId, research.resultMemberId);
                }
                if (research.status !== "IN_PROGRESS" ||
                    research.payment.status !== "PAID" ||
                    !research.payment.providerPaymentId ||
                    !research.payment.paidAt ||
                    research.refund != null ||
                    research.resultMemberId ||
                    relation === FamilyRelation.SELF ||
                    research.relatedToMemberId.toString() !== relatedToMemberId ||
                    research.relationshipToMember !== relationshipToMember)
                    throw new HttpError(409, "Research request is not eligible for member creation");
                const access = await resolveCustomerFamilyTreeAccess(research.customerId.toString());
                if (!access.hasFamilyTree || access.ownerId !== context.ownerId)
                    throw new HttpError(409, "Customer no longer has access to the research family tree");
                if (!gender)
                    throw new HttpError(400, "Research member gender is required");
            }
            const hasRelatedMember = Boolean(relatedToMemberId);
            const hasRelationship = Boolean(relationshipToMember);
            const isJoinedUser = FamilyTreeMemberAccessService.isJoinedUser(context);
            if (isJoinedUser) {
                if (!relatedToMemberId || !relationshipToMember) {
                    throw new Error("Joined members must specify their own member and relationship");
                }
                if (!Types.ObjectId.isValid(relatedToMemberId)) {
                    throw new Error("Invalid related family member ID");
                }
                await FamilyTreeMemberAccessService.assertCanAddRelative(context, relatedToMemberId, relationshipToMember, session);
                if (String(relation) !== String(relationshipToMember)) {
                    throw new Error("Family relation must match the relationship to your member");
                }
            }
            if (isJoinedUser && relation === FamilyRelation.SELF) {
                throw new Error("Joined members cannot create another SELF member");
            }
            if (relation === FamilyRelation.SELF) {
                if (hasRelatedMember || hasRelationship) {
                    throw new Error("SELF member cannot have a relationship link during creation");
                }
            }
            else if (hasRelatedMember !== hasRelationship) {
                throw new Error("relatedToMemberId and relationshipToMember must be provided together");
            }
            FamilyTreeService.validateLifeStatus(lifeStatus, dateOfDeath, dob);
            let relatedMember = null;
            if (relatedToMemberId) {
                relatedMember = await FamilyMember.findOne({
                    _id: new Types.ObjectId(relatedToMemberId),
                    ownerId: new Types.ObjectId(context.ownerId),
                    isDeleted: false,
                }).session(session);
                if (!relatedMember) {
                    throw new Error("Related family member not found or does not belong to this family tree");
                }
            }
            if (relation === FamilyRelation.SELF) {
                const existingSelf = await FamilyMember.exists({
                    ownerId: new Types.ObjectId(context.ownerId),
                    relation: FamilyRelation.SELF,
                    isDeleted: false,
                }).session(session);
                if (existingSelf) {
                    throw new Error("This family tree already has a SELF member");
                }
            }
            const memberData = {
                ownerId: new Types.ObjectId(context.ownerId),
                treeOwnerIds: [new Types.ObjectId(context.ownerId)],
                fullName,
                relation,
                lifeStatus,
                fatherId: null,
                motherId: null,
                spouseIds: [],
                visitors,
                createdBy: new Types.ObjectId(context.actorId),
                updatedBy: new Types.ObjectId(context.actorId),
                source: context.source,
                ...(context.bookingId && { sourceBookingId: new Types.ObjectId(context.bookingId) }),
                ...(context.bookingReference && { sourceBookingReference: context.bookingReference }),
                isDeleted: false,
                ...(gender !== undefined && { gender }),
                ...(dob !== undefined && { dob }),
                ...(lifeStatus === MemberLifeStatus.DECEASED &&
                    dateOfDeath !== undefined && { dateOfDeath }),
                ...(nativeVillage !== undefined && { nativeVillage }),
                ...(state !== undefined && { state }),
                ...(district !== undefined && { district }),
                ...(caste !== undefined && { caste: caste }),
                ...(gotra !== undefined && { gotra: gotra }),
                ...(designatedPandit !== undefined && { designatedPandit }),
                ...(profileImage !== undefined && { profileImage }),
                ...(notes !== undefined && { notes }),
            };
            const createdMembers = await FamilyMember.create([memberData], { session });
            const familyMember = createdMembers[0];
            if (!familyMember) {
                throw new Error("Failed to create family member");
            }
            if (relatedMember && relationshipToMember) {
                await FamilyTreeService.linkFamilyRelationship(context, familyMember, relatedMember, relationshipToMember, session);
                await FamilyTreeService.createRelationshipLinkedActivity(context, familyMember, relatedMember, relationshipToMember, session);
            }
            await FamilyTreeService.createActivity(context, familyMember._id, "MEMBER_ADDED", [
                {
                    field: "member",
                    newValue: {
                        fullName,
                        relation,
                        lifeStatus,
                    },
                },
            ], session);
            if (FamilyTreeService.shouldNotifyOwner(context)) {
                await OutboxService.createEvent({
                    eventType: DOMAIN_EVENTS.FAMILY_TREE_MEMBER_ADDED,
                    aggregateType: "FAMILY_MEMBER",
                    aggregateId: familyMember._id.toString(),
                    payload: {
                        ownerId: context.ownerId,
                        familyMemberId: familyMember._id.toString(),
                        fullName: familyMember.fullName,
                        relation: familyMember.relation,
                        performedByRole: context.actorRole,
                        source: context.source,
                        ...(context.bookingId && { bookingId: context.bookingId }),
                        ...(context.bookingReference && { bookingReference: context.bookingReference }),
                    },
                    session,
                });
            }
            if (researchId) {
                const completed = await FamilyResearchRequest.findOneAndUpdate({
                    _id: researchId,
                    status: "IN_PROGRESS",
                    "payment.status": "PAID",
                    resultMemberId: null,
                    refund: null,
                }, {
                    $set: {
                        status: "COMPLETED",
                        resultMemberId: familyMember._id,
                        completedBy: new Types.ObjectId(context.actorId),
                        completedAt: new Date(),
                        adminNotes: payload.researchAdminNotes?.trim() || null,
                    },
                }, { session, new: true, runValidators: true });
                if (!completed)
                    throw new HttpError(409, "Research request is no longer eligible for completion");
                await OutboxService.createEvent({
                    eventId: DOMAIN_EVENTS.FAMILY_RESEARCH_COMPLETED + ":" + researchId,
                    eventType: DOMAIN_EVENTS.FAMILY_RESEARCH_COMPLETED,
                    aggregateType: "FAMILY_RESEARCH_REQUEST",
                    aggregateId: researchId,
                    payload: { requestId: researchId },
                    session,
                });
            }
            await FamilyTreeService.assertCurrentDelegation(context);
            await session.commitTransaction();
            if (researchId)
                await FamilyResearchNotificationService.syncNotifications(researchId).catch((error) => console.error("Research notification sync failed", error));
            await this.invalidateFamilyTreeCache(context.ownerId);
            return FamilyTreeService.populateMember(context.ownerId, familyMember._id);
        }
        catch (error) {
            if (session.inTransaction())
                await session.abortTransaction();
            throw error;
        }
        finally {
            await session.endSession();
        }
    }
    static async getUnifiedFamilyTree(actorId) {
        const access = await resolveCustomerFamilyTreeAccess(actorId);
        const familyTree = access.type === "MEMBER"
            ? await this.getSharedFamilyTree(access.actorId)
            : await this.getFamilyTree(access.ownerId, true);
        const permissionsMap = await FamilyTreePermissionsService.getNodePermissions({
            type: access.type,
            actorId: access.actorId,
            ownerId: access.ownerId,
            selfMemberId: access.selfMemberId,
        });
        const perspective = new Map();
        for (const item of familyTree.derivedRelationships) {
            if (!perspective.has(item.memberId))
                perspective.set(item.memberId, item.relation);
        }
        const selfId = familyTree.selfMember?.id;
        if (selfId)
            perspective.set(selfId, "SELF");
        if (selfId) {
            for (const node of familyTree.nodes) {
                if (node.hidden || node.id === selfId)
                    continue;
                const gender = node.data.gender?.toLowerCase();
                const spouse = familyTree.edges.some((edge) => edge.relationType === "MARRIAGE" &&
                    ((edge.source === selfId && edge.target === node.id) ||
                        (edge.target === selfId && edge.source === node.id)));
                const child = node.data.fatherId === selfId || node.data.motherId === selfId;
                if (spouse)
                    perspective.set(node.id, gender === "male" ? "HUSBAND" : gender === "female" ? "WIFE" : "SPOUSE");
                else if (child)
                    perspective.set(node.id, gender === "male" ? "SON" : gender === "female" ? "DAUGHTER" : "CHILD");
            }
        }
        const nodes = familyTree.nodes.map((node) => {
            // Preserve hidden structural connectors. Do not expose their profile or permissions.
            if (node.hidden) {
                return node;
            }
            return {
                ...node,
                data: {
                    ...node.data,
                    displayRelation: perspective.get(node.id) ??
                        (access.type === "MEMBER" ? "RELATIVE" : node.data.relation),
                    permissions: permissionsMap.get(node.id) ?? FamilyTreePermissionsService.emptyPermissions(),
                },
            };
        });
        return {
            access: {
                type: access.type,
                hasFamilyTree: access.hasFamilyTree,
                ownerId: access.hasFamilyTree ? access.ownerId : null,
                selfMemberId: familyTree.selfMember?.id ?? null,
                canManageAllMembers: access.canManageAllMembers,
            },
            familyTree: { ...familyTree, nodes },
        };
    }
    static async getFamilyTree(ownerId, bypassCache = false) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        const loader = async () => {
            const allMembers = await FamilyMember.find({ ...FamilyTreeService.treeMemberFilter(ownerId) })
                .select([
                "fullName",
                "relation",
                "gender",
                "dob",
                "lifeStatus",
                "dateOfDeath",
                "fatherId",
                "motherId",
                "spouseIds",
                "nativeVillage",
                "state",
                "district",
                "caste",
                "gotra",
                "designatedPandit",
                "visitors",
                "profileImage",
                "notes",
                "createdBy",
                "updatedBy",
                "source",
                "sourceBookingId",
                "sourceBookingReference",
                "createdAt",
                "updatedAt",
                "isDeleted",
            ].join(" "))
                .populate("createdBy", "fullName role userReference")
                .populate("updatedBy", "fullName role userReference")
                .sort({ createdAt: 1 })
                .lean();
            const members = allMembers.filter((member) => !member.isDeleted);
            const allMemberMap = new Map(allMembers.map((member) => [member._id.toString(), member]));
            const visibleMemberIds = new Set(members.map((member) => member._id.toString()));
            // Build connectivity from existing relationships.
            const adjacency = new Map();
            const connect = (first, second) => {
                if (!allMemberMap.has(second))
                    return;
                if (!adjacency.has(first)) {
                    adjacency.set(first, new Set());
                }
                if (!adjacency.has(second)) {
                    adjacency.set(second, new Set());
                }
                adjacency.get(first).add(second);
                adjacency.get(second).add(first);
            };
            for (const member of allMembers) {
                const memberId = member._id.toString();
                if (member.fatherId) {
                    connect(memberId, member.fatherId.toString());
                }
                if (member.motherId) {
                    connect(memberId, member.motherId.toString());
                }
                for (const spouseId of member.spouseIds ?? []) {
                    connect(memberId, spouseId.toString());
                }
            }
            // Find deleted members connected to surviving family members.
            const reachable = new Set(visibleMemberIds);
            const queue = [...visibleMemberIds];
            for (let index = 0; index < queue.length; index++) {
                const currentId = queue[index];
                for (const relatedId of adjacency.get(currentId) ?? []) {
                    if (reachable.has(relatedId))
                        continue;
                    reachable.add(relatedId);
                    queue.push(relatedId);
                }
            }
            const hiddenMembers = allMembers.filter((member) => member.isDeleted && reachable.has(member._id.toString()));
            const graphMembers = [...members, ...hiddenMembers];
            const memberIdSet = new Set(graphMembers.map((member) => member._id.toString()));
            const memberMap = new Map(graphMembers.map((member) => [member._id.toString(), member]));
            const edges = [];
            const marriageEdgeSet = new Set();
            for (const member of graphMembers) {
                const memberId = member._id.toString();
                if (member.fatherId && memberIdSet.has(member.fatherId.toString())) {
                    const fatherId = member.fatherId.toString();
                    const fatherMember = memberMap.get(fatherId);
                    edges.push({
                        id: `father-${fatherId}-${memberId}`,
                        source: fatherId,
                        target: memberId,
                        relationType: FamilyEdgeType.PARENT,
                        parentType: "FATHER",
                        ...(fatherMember && { sourceRelation: fatherMember.relation }),
                        targetRelation: member.relation,
                    });
                }
                if (member.motherId && memberIdSet.has(member.motherId.toString())) {
                    const motherId = member.motherId.toString();
                    const motherMember = memberMap.get(motherId);
                    edges.push({
                        id: `mother-${motherId}-${memberId}`,
                        source: motherId,
                        target: memberId,
                        relationType: FamilyEdgeType.PARENT,
                        parentType: "MOTHER",
                        ...(motherMember && { sourceRelation: motherMember.relation }),
                        targetRelation: member.relation,
                    });
                }
                for (const spouseObjectId of member.spouseIds ?? []) {
                    const spouseId = spouseObjectId.toString();
                    if (!memberIdSet.has(spouseId)) {
                        continue;
                    }
                    const [source, target] = memberId < spouseId ? [memberId, spouseId] : [spouseId, memberId];
                    const marriageKey = `${source}-${target}`;
                    if (marriageEdgeSet.has(marriageKey)) {
                        continue;
                    }
                    marriageEdgeSet.add(marriageKey);
                    const sourceMember = memberMap.get(source);
                    const targetMember = memberMap.get(target);
                    edges.push({
                        id: `marriage-${marriageKey}`,
                        source,
                        target,
                        relationType: FamilyEdgeType.MARRIAGE,
                        ...(sourceMember && { sourceRelation: sourceMember.relation }),
                        ...(targetMember && { targetRelation: targetMember.relation }),
                    });
                }
            }
            const nodes = graphMembers.map((member) => {
                const id = member._id.toString();
                if (member.isDeleted) {
                    return {
                        id,
                        hidden: true,
                        data: { hidden: true },
                    };
                }
                return {
                    id,
                    hidden: false,
                    data: {
                        fullName: member.fullName,
                        relation: member.relation,
                        gender: member.gender,
                        dob: member.dob,
                        lifeStatus: member.lifeStatus,
                        dateOfDeath: member.dateOfDeath,
                        fatherId: member.fatherId?.toString() && memberIdSet.has(member.fatherId.toString())
                            ? member.fatherId.toString()
                            : null,
                        motherId: member.motherId?.toString() && memberIdSet.has(member.motherId.toString())
                            ? member.motherId.toString()
                            : null,
                        spouseIds: (member.spouseIds ?? [])
                            .map((spouseId) => spouseId.toString())
                            .filter((spouseId) => memberIdSet.has(spouseId)),
                        nativeVillage: member.nativeVillage,
                        state: member.state,
                        district: member.district,
                        caste: member.caste,
                        gotra: member.gotra,
                        designatedPandit: member.designatedPandit,
                        visitors: member.visitors,
                        profileImage: member.profileImage,
                        notes: member.notes,
                        audit: {
                            createdAt: member.createdAt,
                            createdBy: member.createdBy,
                            updatedAt: member.updatedAt,
                            updatedBy: member.updatedBy,
                            source: member.source,
                            bookingId: member.sourceBookingId,
                            bookingReference: member.sourceBookingReference,
                        },
                    },
                };
            });
            const selfMember = members.find((member) => member.relation === FamilyRelation.SELF);
            const derivedRelationships = selfMember
                ? deriveRelationships(allMembers.map((member) => ({
                    id: member._id.toString(),
                    fatherId: member.fatherId?.toString() ?? null,
                    motherId: member.motherId?.toString() ?? null,
                    gender: member.gender ?? null,
                })), selfMember._id.toString()).filter((relationship) => visibleMemberIds.has(relationship.memberId))
                : [];
            const integrityIssues = checkFamilyTreeIntegrity(members.map((member) => ({
                id: member._id.toString(),
                relation: member.relation,
                gender: member.gender ?? null,
                fatherId: member.fatherId?.toString() ?? null,
                motherId: member.motherId?.toString() ?? null,
                spouseIds: (member.spouseIds ?? []).map((id) => id.toString()),
            })));
            const integrity = {
                isValid: !integrityIssues.some((issue) => issue.severity === "ERROR"),
                errorCount: integrityIssues.filter((issue) => issue.severity === "ERROR").length,
                warningCount: integrityIssues.filter((issue) => issue.severity === "WARNING").length,
                issues: integrityIssues,
            };
            const rootMembers = members
                .filter((member) => {
                const hasValidFather = Boolean(member.fatherId && memberIdSet.has(member.fatherId.toString()));
                const hasValidMother = Boolean(member.motherId && memberIdSet.has(member.motherId.toString()));
                return !hasValidFather && !hasValidMother;
            })
                .map((member) => ({
                id: member._id.toString(),
                fullName: member.fullName,
                relation: member.relation,
            }));
            return {
                nodes,
                edges,
                selfMember: selfMember
                    ? {
                        id: selfMember._id.toString(),
                        fullName: selfMember.fullName,
                        relation: selfMember.relation,
                    }
                    : null,
                rootMembers,
                totalMembers: members.length,
                derivedRelationships,
                integrity,
            };
        };
        if (bypassCache)
            return loader();
        return RedisCacheService.getOrSet({
            key: CacheKeys.familyTree(ownerId),
            ttlSeconds: CACHE_TTL_SECONDS.FAMILY_TREE,
            loader,
        });
    }
    static async getSharedFamilyTree(actorId) {
        if (!Types.ObjectId.isValid(actorId)) {
            throw new Error("Invalid authenticated user ID");
        }
        const actorObjectId = new Types.ObjectId(actorId);
        const self = await FamilyMember.findOne({ linkedUserId: actorObjectId, isDeleted: false })
            .select("_id ownerId fullName")
            .lean();
        if (!self) {
            throw new Error("No linked family member found");
        }
        // Only load records belonging to the linked member's original tree. Do not use a client-supplied owner ID.
        const allMembers = await FamilyMember.find({
            ownerId: self.ownerId,
        })
            .select([
            "_id",
            "fullName",
            "relation",
            "gender",
            "dob",
            "lifeStatus",
            "dateOfDeath",
            "fatherId",
            "motherId",
            "spouseIds",
            "nativeVillage",
            "state",
            "district",
            "caste",
            "gotra",
            "designatedPandit",
            "visitors",
            "profileImage",
            "notes",
            "isDeleted",
        ].join(" "))
            .lean();
        const memberMap = new Map(allMembers.map((member) => [member._id.toString(), member]));
        if (!memberMap.has(self._id.toString())) {
            throw new Error("Linked member is not in the family tree");
        }
        const visibleMembers = allMembers.filter((member) => !member.isDeleted);
        const visibleIds = new Set(visibleMembers.map((member) => member._id.toString()));
        // Retain deleted members only as structural connectors when connected to a surviving member.
        const adjacency = new Map();
        const connect = (first, second) => {
            if (!memberMap.has(first) || !memberMap.has(second)) {
                return;
            }
            if (!adjacency.has(first)) {
                adjacency.set(first, new Set());
            }
            if (!adjacency.has(second)) {
                adjacency.set(second, new Set());
            }
            adjacency.get(first).add(second);
            adjacency.get(second).add(first);
        };
        for (const member of allMembers) {
            const id = member._id.toString();
            if (member.fatherId) {
                connect(id, member.fatherId.toString());
            }
            if (member.motherId) {
                connect(id, member.motherId.toString());
            }
            for (const spouseId of member.spouseIds ?? []) {
                connect(id, spouseId.toString());
            }
        }
        const reachable = new Set(visibleIds);
        const queue = [...visibleIds];
        for (let index = 0; index < queue.length; index++) {
            const id = queue[index];
            for (const relatedId of adjacency.get(id) ?? []) {
                if (reachable.has(relatedId))
                    continue;
                reachable.add(relatedId);
                queue.push(relatedId);
            }
        }
        const graphMembers = allMembers.filter((member) => !member.isDeleted || reachable.has(member._id.toString()));
        const graphIds = new Set(graphMembers.map((member) => member._id.toString()));
        const nodes = graphMembers.map((member) => {
            const id = member._id.toString();
            // Deleted members remain structural connectors.
            // Their personal information must not be exposed.
            if (member.isDeleted) {
                return {
                    id,
                    hidden: true,
                    data: {
                        hidden: true,
                    },
                };
            }
            return {
                id,
                hidden: false,
                data: {
                    fullName: member.fullName,
                    relation: member.relation,
                    gender: member.gender,
                    dob: member.dob ?? null,
                    lifeStatus: member.lifeStatus,
                    dateOfDeath: member.dateOfDeath ?? null,
                    fatherId: member.fatherId && graphIds.has(member.fatherId.toString())
                        ? member.fatherId.toString()
                        : null,
                    motherId: member.motherId && graphIds.has(member.motherId.toString())
                        ? member.motherId.toString()
                        : null,
                    spouseIds: (member.spouseIds ?? [])
                        .map((id) => id.toString())
                        .filter((id) => graphIds.has(id)),
                    nativeVillage: member.nativeVillage ?? null,
                    state: member.state ?? null,
                    district: member.district ?? null,
                    caste: member.caste ?? null,
                    gotra: member.gotra ?? null,
                    designatedPandit: member.designatedPandit ?? null,
                    visitors: member.visitors ?? [],
                    profileImage: member.profileImage ?? null,
                    notes: member.notes ?? null,
                    audit: null,
                },
            };
        });
        const edges = [];
        const marriageEdges = new Set();
        for (const member of graphMembers) {
            const id = member._id.toString();
            if (member.fatherId && graphIds.has(member.fatherId.toString())) {
                edges.push({
                    id: `father-${member.fatherId}-${id}`,
                    source: member.fatherId.toString(),
                    target: id,
                    relationType: FamilyEdgeType.PARENT,
                    parentType: "FATHER",
                });
            }
            if (member.motherId && graphIds.has(member.motherId.toString())) {
                edges.push({
                    id: `mother-${member.motherId}-${id}`,
                    source: member.motherId.toString(),
                    target: id,
                    relationType: FamilyEdgeType.PARENT,
                    parentType: "MOTHER",
                });
            }
            for (const spouseId of member.spouseIds ?? []) {
                const otherId = spouseId.toString();
                if (!graphIds.has(otherId))
                    continue;
                const [source, target] = id < otherId ? [id, otherId] : [otherId, id];
                const edgeId = `marriage-${source}-${target}`;
                if (marriageEdges.has(edgeId))
                    continue;
                marriageEdges.add(edgeId);
                edges.push({
                    id: edgeId,
                    source,
                    target,
                    relationType: FamilyEdgeType.MARRIAGE,
                });
            }
        }
        const rootMembers = visibleMembers
            .filter((member) => {
            const hasValidFather = Boolean(member.fatherId && graphIds.has(member.fatherId.toString()));
            const hasValidMother = Boolean(member.motherId && graphIds.has(member.motherId.toString()));
            return !hasValidFather && !hasValidMother;
        })
            .map((member) => ({
            id: member._id.toString(),
            fullName: member.fullName,
            relation: member.relation,
        }));
        const derivedRelationships = deriveRelationships(allMembers.map((member) => ({
            id: member._id.toString(),
            fatherId: member.fatherId?.toString() ?? null,
            motherId: member.motherId?.toString() ?? null,
            gender: member.gender ?? null,
        })), self._id.toString()).filter((relationship) => visibleIds.has(relationship.memberId));
        const integrityIssues = checkFamilyTreeIntegrity(visibleMembers.map((member) => ({
            id: member._id.toString(),
            relation: member.relation,
            gender: member.gender ?? null,
            fatherId: member.fatherId?.toString() ?? null,
            motherId: member.motherId?.toString() ?? null,
            spouseIds: (member.spouseIds ?? []).map((id) => id.toString()),
        })));
        const integrity = {
            isValid: !integrityIssues.some((issue) => issue.severity === "ERROR"),
            errorCount: integrityIssues.filter((issue) => issue.severity === "ERROR").length,
            warningCount: integrityIssues.filter((issue) => issue.severity === "WARNING").length,
            issues: integrityIssues,
        };
        return {
            nodes,
            edges,
            selfMember: {
                id: self._id.toString(),
                fullName: self.fullName,
                relation: FamilyRelation.SELF,
            },
            rootMembers,
            totalMembers: visibleMembers.length,
            derivedRelationships,
            integrity,
        };
    }
    static async getFamilyMembers(ownerId, query, bypassCache = false) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        const { search, relation, gender, lifeStatus, page = 1, limit = 20 } = query;
        const pageNumber = Number.isInteger(page) && page > 0 ? page : 1;
        const limitNumber = Number.isInteger(limit) && limit > 0 ? Math.min(100, limit) : 20;
        const skip = (pageNumber - 1) * limitNumber;
        const filter = {
            ...FamilyTreeService.treeMemberFilter(ownerId),
            isDeleted: false,
        };
        if (search?.trim()) {
            filter.fullName = { $regex: FamilyTreeService.escapeRegex(search.trim()), $options: "i" };
        }
        if (relation) {
            filter.relation = relation;
        }
        if (gender) {
            filter.gender = gender;
        }
        if (lifeStatus) {
            filter.lifeStatus = lifeStatus;
        }
        const cacheKey = CacheKeys.familyMemberList(ownerId, {
            search,
            relation,
            gender,
            lifeStatus,
            page: pageNumber,
            limit: limitNumber,
        });
        const loader = async () => {
            const [familyMembers, totalMembers] = await Promise.all([
                FamilyMember.find(filter)
                    .select([
                    "fullName",
                    "relation",
                    "gender",
                    "dob",
                    "lifeStatus",
                    "dateOfDeath",
                    "fatherId",
                    "motherId",
                    "spouseIds",
                    "nativeVillage",
                    "state",
                    "district",
                    "profileImage",
                    "createdBy",
                    "updatedBy",
                    "source",
                    "sourceBookingId",
                    "sourceBookingReference",
                    "createdAt",
                    "updatedAt",
                ].join(" "))
                    .populate({
                    path: "fatherId",
                    select: FAMILY_MEMBER_POPULATE_SELECT,
                    match: { isDeleted: false },
                })
                    .populate({
                    path: "motherId",
                    select: FAMILY_MEMBER_POPULATE_SELECT,
                    match: { isDeleted: false },
                })
                    .populate({
                    path: "spouseIds",
                    select: FAMILY_MEMBER_POPULATE_SELECT,
                    match: { isDeleted: false },
                })
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(limitNumber)
                    .lean(),
                FamilyMember.countDocuments(filter),
            ]);
            const totalPages = Math.ceil(totalMembers / limitNumber);
            return {
                familyMembers,
                pagination: {
                    currentPage: pageNumber,
                    totalPages,
                    totalMembers,
                    limit: limitNumber,
                    hasNextPage: pageNumber < totalPages,
                    hasPreviousPage: pageNumber > 1,
                },
            };
        };
        if (bypassCache)
            return loader();
        return RedisCacheService.getOrSet({
            key: cacheKey,
            ttlSeconds: CACHE_TTL_SECONDS.FAMILY_MEMBER_LIST,
            loader,
        });
    }
    static async getDeletedFamilyMembers(ownerId, query, context) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        const { search, relation, gender, lifeStatus, page = 1, limit = 20 } = query;
        const pageNumber = Number.isInteger(page) && page > 0 ? page : 1;
        const limitNumber = Number.isInteger(limit) && limit > 0 ? Math.min(100, limit) : 20;
        const skip = (pageNumber - 1) * limitNumber;
        const filter = {
            ownerId: new Types.ObjectId(ownerId),
            isDeleted: true,
        };
        if (search?.trim()) {
            filter.fullName = { $regex: FamilyTreeService.escapeRegex(search.trim()), $options: "i" };
        }
        if (relation) {
            filter.relation = relation;
        }
        if (gender) {
            filter.gender = gender;
        }
        if (lifeStatus) {
            filter.lifeStatus = lifeStatus;
        }
        if (context && context.source === "CUSTOMER_SELF" && context.actorId !== context.ownerId) {
            if (context.ownerId !== ownerId) {
                throw new Error("Not authorized to access this family tree");
            }
            const self = await FamilyMember.findOne({
                ownerId: new Types.ObjectId(context.ownerId),
                linkedUserId: new Types.ObjectId(context.actorId),
                isDeleted: false,
            })
                .select("_id spouseIds")
                .lean();
            if (!self) {
                throw new Error("Not authorized to access this family tree");
            }
            const branchRestriction = {
                deletedBy: new Types.ObjectId(context.actorId),
                linkedUserId: null,
                relation: { $ne: FamilyRelation.SELF },
                _id: { $ne: self._id },
                $or: [
                    // Own direct children.
                    { fatherId: self._id },
                    { motherId: self._id },
                    // Own reciprocal spouses.
                    {
                        _id: { $in: self.spouseIds ?? [] },
                        spouseIds: self._id,
                    },
                ],
            };
            filter.$and = [...(Array.isArray(filter.$and) ? filter.$and : []), branchRestriction];
        }
        const [familyMembers, totalMembers] = await Promise.all([
            FamilyMember.find(filter)
                .select([
                "fullName",
                "relation",
                "gender",
                "dob",
                "lifeStatus",
                "dateOfDeath",
                "fatherId",
                "motherId",
                "spouseIds",
                "nativeVillage",
                "state",
                "district",
                "profileImage",
                "source",
                "isDeleted",
                "deletedAt",
                "deletedBy",
                "deletionReason",
                "createdAt",
                "updatedAt",
            ].join(" "))
                .sort({ deletedAt: -1, _id: -1 })
                .skip(skip)
                .limit(limitNumber)
                .lean(),
            FamilyMember.countDocuments(filter),
        ]);
        const totalPages = Math.ceil(totalMembers / limitNumber);
        return {
            familyMembers,
            pagination: {
                currentPage: pageNumber,
                totalPages,
                totalMembers,
                limit: limitNumber,
                hasNextPage: pageNumber < totalPages,
                hasPreviousPage: pageNumber > 1,
            },
        };
    }
    static async getFamilyMemberById(ownerId, familyMemberId, bypassCache = false) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        const loader = async () => {
            const familyMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(familyMemberId),
                ownerId: new Types.ObjectId(ownerId),
                isDeleted: false,
            })
                .populate({
                path: "fatherId",
                select: FAMILY_MEMBER_POPULATE_SELECT,
                match: { isDeleted: false },
            })
                .populate({
                path: "motherId",
                select: FAMILY_MEMBER_POPULATE_SELECT,
                match: { isDeleted: false },
            })
                .populate({
                path: "spouseIds",
                select: FAMILY_MEMBER_POPULATE_SELECT,
                match: { isDeleted: false },
            })
                .populate("createdBy", "fullName role userReference")
                .populate("updatedBy", "fullName role userReference")
                .lean();
            if (!familyMember) {
                throw new Error("Family member not found");
            }
            const children = await FamilyMember.find({
                ownerId: new Types.ObjectId(ownerId),
                isDeleted: false,
                $or: [{ fatherId: familyMember._id }, { motherId: familyMember._id }],
            })
                .select("fullName relation gender dob lifeStatus dateOfDeath profileImage fatherId motherId")
                .sort({ dob: 1, createdAt: 1 })
                .lean();
            return {
                ...familyMember,
                children,
                audit: {
                    createdAt: familyMember.createdAt,
                    createdBy: familyMember.createdBy,
                    updatedAt: familyMember.updatedAt,
                    updatedBy: familyMember.updatedBy,
                    source: familyMember.source,
                    bookingId: familyMember.sourceBookingId,
                    bookingReference: familyMember.sourceBookingReference,
                },
            };
        };
        if (bypassCache)
            return loader();
        return RedisCacheService.getOrSet({
            key: CacheKeys.familyMemberDetail(ownerId, familyMemberId),
            ttlSeconds: CACHE_TTL_SECONDS.FAMILY_MEMBER_DETAIL,
            loader,
        });
    }
    static async updateFamilyMember(context, familyMemberId, payload) {
        FamilyTreeService.validateContext(context);
        await FamilyTreeService.assertCurrentDelegation(context);
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        const session = await mongoose.startSession();
        session.startTransaction();
        try {
            const existingMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(familyMemberId),
                ownerId: new Types.ObjectId(context.ownerId),
                isDeleted: false,
            }).session(session);
            if (!existingMember) {
                throw new Error("Family member not found");
            }
            await FamilyTreeMemberAccessService.assertCanEditMember(context, existingMember, session);
            const finalLifeStatus = payload.lifeStatus ?? existingMember.lifeStatus;
            let finalDateOfDeath;
            if (payload.lifeStatus === MemberLifeStatus.ALIVE) {
                finalDateOfDeath = null;
            }
            else if (payload.dateOfDeath !== undefined) {
                finalDateOfDeath = payload.dateOfDeath;
            }
            else {
                finalDateOfDeath = existingMember.dateOfDeath;
            }
            const finalDob = payload.dob !== undefined ? payload.dob : existingMember.dob;
            FamilyTreeService.validateLifeStatus(finalLifeStatus, finalDateOfDeath, finalDob);
            const updateData = {};
            const normalFields = [
                "fullName",
                "gender",
                "nativeVillage",
                "state",
                "district",
                "designatedPandit",
                "visitors",
                "profileImage",
                "notes",
            ];
            for (const field of normalFields) {
                if (payload[field] !== undefined) {
                    updateData[field] = payload[field];
                }
            }
            if (payload.dob !== undefined) {
                updateData.dob = payload.dob ?? null;
            }
            if (payload.lifeStatus !== undefined) {
                updateData.lifeStatus = payload.lifeStatus;
            }
            if (payload.lifeStatus === MemberLifeStatus.ALIVE) {
                updateData.dateOfDeath = null;
            }
            else if (payload.dateOfDeath !== undefined) {
                updateData.dateOfDeath = payload.dateOfDeath ?? null;
            }
            if (payload.caste !== undefined) {
                updateData.caste = payload.caste ?? null;
            }
            if (payload.gotra !== undefined) {
                updateData.gotra = payload.gotra ?? null;
            }
            const changes = FamilyTreeService.buildChanges(existingMember, updateData);
            if (changes.length === 0) {
                await session.abortTransaction();
                return FamilyTreeService.populateMember(context.ownerId, familyMemberId);
            }
            updateData.updatedBy = new Types.ObjectId(context.actorId);
            await FamilyMember.updateOne({ _id: existingMember._id, ownerId: new Types.ObjectId(context.ownerId), isDeleted: false }, { $set: updateData }, { session, runValidators: true });
            await FamilyTreeService.createActivity(context, existingMember._id, "MEMBER_UPDATED", changes, session);
            if (FamilyTreeService.shouldNotifyOwner(context)) {
                await OutboxService.createEvent({
                    eventType: DOMAIN_EVENTS.FAMILY_TREE_MEMBER_UPDATED,
                    aggregateType: "FAMILY_MEMBER",
                    aggregateId: existingMember._id.toString(),
                    payload: {
                        ownerId: context.ownerId,
                        familyMemberId: existingMember._id.toString(),
                        fullName: typeof updateData.fullName === "string"
                            ? updateData.fullName
                            : existingMember.fullName,
                        changedFields: changes.map((change) => change.field),
                        performedByRole: context.actorRole,
                        source: context.source,
                        ...(context.bookingId && { bookingId: context.bookingId }),
                        ...(context.bookingReference && { bookingReference: context.bookingReference }),
                    },
                    session,
                });
            }
            await FamilyTreeService.assertCurrentDelegation(context);
            await session.commitTransaction();
            await this.invalidateFamilyTreeCache(context.ownerId);
            return FamilyTreeService.populateMember(context.ownerId, familyMemberId);
        }
        catch (error) {
            await session.abortTransaction();
            throw error;
        }
        finally {
            await session.endSession();
        }
    }
    static async deleteFamilyMember(context, familyMemberId, reason) {
        FamilyTreeService.validateContext(context);
        await FamilyTreeService.assertCurrentDelegation(context);
        const isJoinedUser = FamilyTreeMemberAccessService.isJoinedUser(context);
        if (!isJoinedUser) {
            await FamilyTreeMemberAccessService.assertOwnerOnly(context);
        }
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        if (!reason || reason.trim().length < 3) {
            throw new Error("Deletion reason is required");
        }
        const session = await mongoose.startSession();
        session.startTransaction();
        try {
            const familyMember = await FamilyMember.findOne({
                _id: new Types.ObjectId(familyMemberId),
                ownerId: new Types.ObjectId(context.ownerId),
                isDeleted: false,
            }).session(session);
            if (!familyMember) {
                throw new Error("Family member not found");
            }
            if (isJoinedUser) {
                await FamilyTreeMemberAccessService.assertCanDeleteBranchMember(context.delegatedCustomerId ?? context.actorId, context.ownerId, familyMember, session);
            }
            if (familyMember.relation === FamilyRelation.SELF) {
                throw new Error("The SELF family member cannot be deleted");
            }
            const children = await FamilyMember.find({
                ownerId: new Types.ObjectId(context.ownerId),
                isDeleted: false,
                $or: [{ fatherId: familyMember._id }, { motherId: familyMember._id }],
            })
                .select("_id fatherId motherId")
                .session(session);
            const seenParentPairs = new Set();
            for (const child of children) {
                if (!child.fatherId || !child.motherId) {
                    continue;
                }
                const pairKey = `${child.fatherId}:${child.motherId}`;
                if (seenParentPairs.has(pairKey)) {
                    throw new Error("Cannot delete a shared parent of confirmed full siblings");
                }
                seenParentPairs.add(pairKey);
            }
            // This is a soft delete. Keep relationship references intact so restoration can fully recover the tree. Read queries hide deleted related members.
            familyMember.isDeleted = true;
            familyMember.deletedAt = new Date();
            familyMember.deletedBy = new Types.ObjectId(context.actorId);
            familyMember.deletionReason = reason.trim();
            familyMember.updatedBy = new Types.ObjectId(context.actorId);
            await familyMember.save({ session });
            await FamilyTreeService.createActivity(context, familyMember._id, "MEMBER_DELETED", [{ field: "isDeleted", oldValue: false, newValue: true }], session, {
                reason: reason.trim(),
                metadata: { fullName: familyMember.fullName, relation: familyMember.relation },
            });
            if (FamilyTreeService.shouldNotifyOwner(context)) {
                await OutboxService.createEvent({
                    eventType: DOMAIN_EVENTS.FAMILY_TREE_MEMBER_DELETED,
                    aggregateType: "FAMILY_MEMBER",
                    aggregateId: familyMember._id.toString(),
                    payload: {
                        ownerId: context.ownerId,
                        familyMemberId: familyMember._id.toString(),
                        fullName: familyMember.fullName,
                        relation: familyMember.relation,
                        reason: reason.trim(),
                        performedByRole: context.actorRole,
                        source: context.source,
                        ...(context.bookingId && { bookingId: context.bookingId }),
                        ...(context.bookingReference && { bookingReference: context.bookingReference }),
                    },
                    session,
                });
            }
            await FamilyTreeService.assertCurrentDelegation(context);
            await session.commitTransaction();
            await this.invalidateFamilyTreeCache(context.ownerId);
            return {
                id: familyMember._id,
                fullName: familyMember.fullName,
                deletedAt: familyMember.deletedAt,
                deletedBy: familyMember.deletedBy,
                reason: familyMember.deletionReason,
            };
        }
        catch (error) {
            await session.abortTransaction();
            throw error;
        }
        finally {
            await session.endSession();
        }
    }
    static async getFamilyTreeActivities(ownerId, query) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        const { action, familyMemberId, performedBy, bookingId, searchTerm, page = 1, limit = 20, } = query;
        const pageNumber = Number.isInteger(page) && page > 0 ? page : 1;
        const limitNumber = Number.isInteger(limit) && limit > 0 ? Math.min(100, limit) : 20;
        const skip = (pageNumber - 1) * limitNumber;
        if (!Number.isSafeInteger(skip)) {
            throw new HttpError(400, "Invalid pagination");
        }
        // Mandatory owner scope.
        const filter = {
            ownerId: new Types.ObjectId(ownerId),
        };
        // Existing action filter.
        if (action) {
            filter.action = action;
        }
        // Existing family member filter.
        if (familyMemberId) {
            if (!Types.ObjectId.isValid(familyMemberId)) {
                throw new Error("Invalid family member ID");
            }
            filter.familyMemberId = new Types.ObjectId(familyMemberId);
        }
        // Existing performed-by filter.
        if (performedBy) {
            if (!Types.ObjectId.isValid(performedBy)) {
                throw new Error("Invalid performed-by user ID");
            }
            filter.performedBy = new Types.ObjectId(performedBy);
        }
        // Existing booking filter.
        if (bookingId) {
            if (!Types.ObjectId.isValid(bookingId)) {
                throw new Error("Invalid booking ID");
            }
            filter.bookingId = new Types.ObjectId(bookingId);
        }
        // Apply search without replacing existing filters.
        const searchFilter = await this.buildActivitySearchFilter(filter, searchTerm);
        if (searchFilter) {
            filter.$and = [searchFilter];
        }
        const [activities, totalActivities] = await Promise.all([
            FamilyTreeActivity.find(filter)
                .populate("familyMemberId", "fullName relation gender lifeStatus profileImage isDeleted")
                .populate("performedBy", "fullName role userReference profileImage")
                .populate("bookingId", "bookingReference status")
                .sort({
                createdAt: -1,
                _id: -1,
            })
                .skip(skip)
                .limit(limitNumber)
                .lean(),
            FamilyTreeActivity.countDocuments(filter),
        ]);
        const totalPages = Math.ceil(totalActivities / limitNumber);
        return {
            activities,
            pagination: {
                currentPage: pageNumber,
                totalPages,
                totalActivities,
                limit: limitNumber,
                hasNextPage: pageNumber < totalPages,
                hasPreviousPage: pageNumber > 1,
            },
        };
    }
    static async getFamilyMemberActivities(ownerId, familyMemberId, query) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        const { searchTerm, page = 1, limit = 20 } = query;
        const pageNumber = Number.isInteger(page) && page > 0 ? page : 1;
        const limitNumber = Number.isInteger(limit) && limit > 0 ? Math.min(100, limit) : 20;
        const skip = (pageNumber - 1) * limitNumber;
        if (!Number.isSafeInteger(skip)) {
            throw new HttpError(400, "Invalid pagination");
        }
        const ownerObjectId = new Types.ObjectId(ownerId);
        const familyMemberObjectId = new Types.ObjectId(familyMemberId);
        // IMPORTANT:
        // Deleted members must retain their audit history.
        // Do not add isDeleted: false to this query.
        const familyMember = await FamilyMember.findOne({
            _id: familyMemberObjectId,
            ownerId: ownerObjectId,
        })
            .select("fullName relation gender lifeStatus profileImage isDeleted deletedAt deletionReason")
            .lean();
        if (!familyMember) {
            throw new Error("Family member not found");
        }
        // Mandatory owner and family member scope.
        const filter = {
            ownerId: ownerObjectId,
            familyMemberId: familyMemberObjectId,
        };
        // Apply search only within this member's history.
        const searchFilter = await this.buildActivitySearchFilter(filter, searchTerm);
        if (searchFilter) {
            filter.$and = [searchFilter];
        }
        const [activities, totalActivities] = await Promise.all([
            FamilyTreeActivity.find(filter)
                .populate("performedBy", "fullName role userReference profileImage")
                .populate("bookingId", "bookingReference status")
                .sort({
                createdAt: -1,
                _id: -1,
            })
                .skip(skip)
                .limit(limitNumber)
                .lean(),
            FamilyTreeActivity.countDocuments(filter),
        ]);
        const totalPages = Math.ceil(totalActivities / limitNumber);
        return {
            familyMember,
            activities,
            pagination: {
                currentPage: pageNumber,
                totalPages,
                totalActivities,
                limit: limitNumber,
                hasNextPage: pageNumber < totalPages,
                hasPreviousPage: pageNumber > 1,
            },
        };
    }
    static async assertParentWasNotReplaced(context, member, session) {
        const ownerId = new Types.ObjectId(context.ownerId);
        const memberId = member._id.toString();
        const replacements = await FamilyTreeActivity.find({
            ownerId,
            action: "RELATIONSHIP_LINKED",
            "metadata.operation": "PARENT_REPLACEMENT",
            "metadata.previousParentId": memberId,
            ...(member.deletedAt && { createdAt: { $gte: member.deletedAt } }),
        })
            .select("familyMemberId metadata")
            .session(session)
            .lean();
        for (const replacement of replacements) {
            const metadata = replacement.metadata;
            const relationship = metadata?.relationship;
            if (relationship !== "FATHER" && relationship !== "MOTHER") {
                continue;
            }
            const child = await FamilyMember.findOne({ _id: replacement.familyMemberId, ownerId })
                .select("fatherId motherId")
                .session(session)
                .lean();
            if (!child) {
                continue;
            }
            const currentParentId = relationship === "FATHER" ? child.fatherId : child.motherId;
            if (currentParentId?.toString() !== memberId) {
                throw new Error(`Cannot restore ${member.fullName} because the original parent relationship has been replaced`);
            }
        }
    }
    static async assertCanRestoreFamilyMember(context, member, session) {
        if (!member.isDeleted) {
            throw new Error("Family member is not deleted");
        }
        await FamilyTreeService.assertParentWasNotReplaced(context, member, session);
        const ownerId = new Types.ObjectId(context.ownerId);
        const memberId = member._id.toString();
        // Include deleted members because they may still represent structural connections in the tree.
        const members = await FamilyMember.find({ ownerId })
            .select("_id relation gender fatherId motherId spouseIds isDeleted")
            .session(session)
            .lean();
        const memberMap = new Map(members.map((item) => [item._id.toString(), item]));
        // Prevent multiple active SELF members.
        if (member.relation === FamilyRelation.SELF) {
            const existingSelf = members.some((item) => item._id.toString() !== memberId &&
                item.relation === FamilyRelation.SELF &&
                !item.isDeleted);
            if (existingSelf) {
                throw new Error("Cannot restore member because an active SELF member already exists");
            }
        }
        // Validate outgoing parent relationships.
        const parentReferences = [
            {
                id: member.fatherId,
                gender: Gender.MALE,
                label: "father",
            },
            {
                id: member.motherId,
                gender: Gender.FEMALE,
                label: "mother",
            },
        ];
        if (member.fatherId && member.motherId && member.fatherId.equals(member.motherId)) {
            throw new Error("Cannot restore member with identical father and mother references");
        }
        for (const reference of parentReferences) {
            if (!reference.id) {
                continue;
            }
            const parentId = reference.id.toString();
            if (parentId === memberId) {
                throw new Error("Cannot restore a member linked as their own parent");
            }
            const parent = memberMap.get(parentId);
            if (!parent) {
                throw new Error(`Cannot restore member because the ${reference.label} reference is invalid`);
            }
            if (parent.gender && parent.gender !== reference.gender) {
                throw new Error(`Cannot restore member because the ${reference.label} gender is invalid`);
            }
        }
        // Validate incoming parent relationships.
        for (const child of members) {
            const childId = child._id.toString();
            if (childId === memberId) {
                continue;
            }
            const isFather = child.fatherId?.toString() === memberId;
            const isMother = child.motherId?.toString() === memberId;
            if (isFather && isMother) {
                throw new Error("Cannot restore member linked as both father and mother");
            }
            if (isFather && member.gender && member.gender !== Gender.MALE) {
                throw new Error("Cannot restore member because an incoming father relationship is invalid");
            }
            if (isMother && member.gender && member.gender !== Gender.FEMALE) {
                throw new Error("Cannot restore member because an incoming mother relationship is invalid");
            }
        }
        // Validate outgoing spouse relationships.
        const spouseIds = new Set(member.spouseIds.map((id) => id.toString()));
        for (const spouseId of spouseIds) {
            if (spouseId === memberId) {
                throw new Error("Cannot restore a member linked as their own spouse");
            }
            const spouse = memberMap.get(spouseId);
            if (!spouse) {
                throw new Error("Cannot restore member because a spouse reference is invalid");
            }
            const hasReverseLink = spouse.spouseIds.some((id) => id.toString() === memberId);
            if (!hasReverseLink) {
                throw new Error("Cannot restore member because a spouse relationship is inconsistent");
            }
        }
        // Validate incoming spouse relationships.
        for (const relatedMember of members) {
            const relatedMemberId = relatedMember._id.toString();
            if (relatedMemberId === memberId) {
                continue;
            }
            const hasIncomingSpouseLink = relatedMember.spouseIds.some((id) => id.toString() === memberId);
            if (hasIncomingSpouseLink && !spouseIds.has(relatedMemberId)) {
                throw new Error("Cannot restore member because an incoming spouse relationship is inconsistent");
            }
        }
        // Validate ancestry, including deleted ancestors.
        const visiting = new Set();
        const visited = new Set();
        const visitAncestor = (id) => {
            if (visiting.has(id)) {
                throw new Error("Cannot restore member because an ancestry cycle exists");
            }
            if (visited.has(id)) {
                return;
            }
            const currentMember = memberMap.get(id);
            if (!currentMember) {
                throw new Error("Cannot restore member because an ancestor reference is invalid");
            }
            visiting.add(id);
            if (currentMember.fatherId) {
                visitAncestor(currentMember.fatherId.toString());
            }
            if (currentMember.motherId) {
                visitAncestor(currentMember.motherId.toString());
            }
            visiting.delete(id);
            visited.add(id);
        };
        visitAncestor(memberId);
    }
    static async restoreFamilyMember(context, familyMemberId, reason) {
        const { ownerId, actorId } = context;
        FamilyTreeService.validateContext(context);
        await FamilyTreeService.assertCurrentDelegation(context);
        if (context.delegatedCustomerId)
            throw new Error("Not authorized to restore through delegated access");
        const isJoinedUser = FamilyTreeMemberAccessService.isJoinedUser(context);
        if (!isJoinedUser) {
            await FamilyTreeMemberAccessService.assertOwnerOnly(context);
        }
        if (!Types.ObjectId.isValid(familyMemberId)) {
            throw new Error("Invalid family member ID");
        }
        const session = await mongoose.startSession();
        try {
            let restoredMember = null;
            await session.withTransaction(async () => {
                const member = await FamilyMember.findOne({
                    _id: new Types.ObjectId(familyMemberId),
                    ownerId: new Types.ObjectId(ownerId),
                }).session(session);
                if (!member) {
                    throw new Error("Family member not found");
                }
                if (isJoinedUser) {
                    await FamilyTreeMemberAccessService.assertCanRestoreBranchMember(context, member, session);
                }
                await FamilyTreeService.assertCanRestoreFamilyMember(context, member, session);
                const previousDeletionState = {
                    isDeleted: member.isDeleted,
                    deletedAt: member.deletedAt ?? null,
                    deletedBy: member.deletedBy ?? null,
                    deletionReason: member.deletionReason ?? null,
                };
                member.isDeleted = false;
                member.deletedAt = null;
                member.deletedBy = null;
                member.deletionReason = null;
                member.updatedBy = new Types.ObjectId(actorId);
                await member.save({ session });
                await FamilyTreeService.createActivity(context, member._id, "MEMBER_RESTORED", [
                    { field: "isDeleted", oldValue: previousDeletionState.isDeleted, newValue: false },
                    { field: "deletedAt", oldValue: previousDeletionState.deletedAt, newValue: null },
                    { field: "deletedBy", oldValue: previousDeletionState.deletedBy, newValue: null },
                    {
                        field: "deletionReason",
                        oldValue: previousDeletionState.deletionReason,
                        newValue: null,
                    },
                ], session, {
                    metadata: { ...(reason && { restoreReason: reason }) },
                });
                if (FamilyTreeService.shouldNotifyOwner(context)) {
                    await OutboxService.createEvent({
                        eventType: DOMAIN_EVENTS.FAMILY_TREE_MEMBER_RESTORED,
                        aggregateType: "FAMILY_MEMBER",
                        aggregateId: member._id.toString(),
                        payload: {
                            ownerId: context.ownerId,
                            familyMemberId: member._id.toString(),
                            fullName: member.fullName,
                            relation: member.relation,
                            performedByRole: context.actorRole,
                            source: context.source,
                            ...(reason?.trim() && { reason: reason.trim() }),
                            ...(context.bookingId && { bookingId: context.bookingId }),
                            ...(context.bookingReference && { bookingReference: context.bookingReference }),
                        },
                        session,
                    });
                }
                restoredMember = await FamilyMember.findById(member._id)
                    .populate("createdBy", "fullName role profileImage")
                    .populate("updatedBy", "fullName role profileImage")
                    .populate({
                    path: "fatherId",
                    select: "fullName relation gender lifeStatus profileImage",
                    match: { isDeleted: false },
                })
                    .populate({
                    path: "motherId",
                    select: "fullName relation gender lifeStatus profileImage",
                    match: { isDeleted: false },
                })
                    .populate({
                    path: "spouseIds",
                    select: "fullName relation gender lifeStatus profileImage",
                    match: { isDeleted: false },
                })
                    .session(session);
            });
            if (!restoredMember) {
                throw new Error("Failed to restore family member");
            }
            await this.invalidateFamilyTreeCache(ownerId);
            return restoredMember;
        }
        finally {
            await session.endSession();
        }
    }
    static async exportFamilyMembersToCsv(ownerId, memberIds) {
        if (typeof ownerId !== "string" || !/^[a-fA-F0-9]{24}$/.test(ownerId)) {
            throw new Error("Invalid family tree owner ID");
        }
        if (!Array.isArray(memberIds) || memberIds.length === 0) {
            throw new Error("At least one family member ID is required");
        }
        if (memberIds.length > 1000) {
            throw new Error("A maximum of 1000 family members can be exported at once");
        }
        if (memberIds.some((memberId) => typeof memberId !== "string" || !/^[a-fA-F0-9]{24}$/.test(memberId))) {
            throw new Error("Invalid family member ID");
        }
        const uniqueMemberIds = [...new Set(memberIds.map((memberId) => memberId.toLowerCase()))];
        const ownerObjectId = new Types.ObjectId(ownerId);
        const memberObjectIds = uniqueMemberIds.map((memberId) => new Types.ObjectId(memberId));
        // IMPORTANT: ownerId is included in the query. Therefore even if a caller somehow provides another user's valid family-member ObjectId, that member cannot be exported.
        const members = await FamilyMember.find({
            _id: { $in: memberObjectIds },
            ownerId: ownerObjectId,
            isDeleted: false,
        })
            .select([
            "fullName",
            "relation",
            "gender",
            "dob",
            "lifeStatus",
            "dateOfDeath",
            "fatherId",
            "motherId",
            "spouseIds",
            "nativeVillage",
            "state",
            "district",
            "caste",
            "gotra",
            "designatedPandit",
            "visitors",
            "profileImage",
            "notes",
            "source",
            "sourceBookingId",
            "sourceBookingReference",
            "createdBy",
            "updatedBy",
            "createdAt",
            "updatedAt",
        ].join(" "))
            .populate({
            path: "fatherId",
            select: "fullName relation",
            match: { isDeleted: false, ownerId: ownerObjectId },
        })
            .populate({
            path: "motherId",
            select: "fullName relation",
            match: { isDeleted: false, ownerId: ownerObjectId },
        })
            .populate({
            path: "spouseIds",
            select: "fullName relation",
            match: { isDeleted: false, ownerId: ownerObjectId },
        })
            .populate({ path: "createdBy", select: "fullName role userReference" })
            .populate({ path: "updatedBy", select: "fullName role userReference" })
            .lean();
        if (members.length !== uniqueMemberIds.length) {
            throw new Error("One or more family members not found for export");
        }
        // Keep CSV rows in the same order as IDs received from frontend.
        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));
        const orderedMembers = uniqueMemberIds.map((memberId) => {
            const member = memberMap.get(memberId);
            if (!member) {
                throw new Error("One or more family members not found for export");
            }
            return member;
        });
        const formatDate = (value) => {
            if (!value) {
                return "";
            }
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) {
                return "";
            }
            return date.toISOString();
        };
        const getPopulatedName = (value) => {
            if (!value || typeof value !== "object") {
                return "";
            }
            if ("fullName" in value && typeof value.fullName === "string") {
                return value.fullName;
            }
            return "";
        };
        const getActorName = (value) => {
            if (!value || typeof value !== "object") {
                return "";
            }
            if ("fullName" in value && typeof value.fullName === "string") {
                return value.fullName;
            }
            return "";
        };
        const headers = [
            "Member ID",
            "Full Name",
            "Relation",
            "Gender",
            "Date Of Birth",
            "Life Status",
            "Date Of Death",
            "Father",
            "Mother",
            "Spouses",
            "Native Village",
            "State",
            "District",
            "Caste",
            "Gotra",
            "Designated Pandit",
            "Visitors",
            "Profile Image",
            "Notes",
            "Source",
            "Booking Reference",
            "Created By",
            "Updated By",
            "Created At",
            "Updated At",
        ];
        const rows = orderedMembers.map((member) => {
            const spouseNames = Array.isArray(member.spouseIds)
                ? member.spouseIds
                    .map((spouse) => getPopulatedName(spouse))
                    .filter(Boolean)
                    .join(" | ")
                : "";
            const visitors = Array.isArray(member.visitors)
                ? member.visitors.filter(Boolean).join(" | ")
                : "";
            return [
                member._id.toString(),
                member.fullName,
                member.relation,
                member.gender ?? "",
                formatDate(member.dob),
                member.lifeStatus,
                formatDate(member.dateOfDeath),
                getPopulatedName(member.fatherId),
                getPopulatedName(member.motherId),
                spouseNames,
                member.nativeVillage ?? "",
                member.state ?? "",
                member.district ?? "",
                member.caste ?? "",
                member.gotra ?? "",
                member.designatedPandit ?? "",
                visitors,
                member.profileImage ?? "",
                member.notes ?? "",
                member.source,
                member.sourceBookingReference ?? "",
                getActorName(member.createdBy),
                getActorName(member.updatedBy),
                formatDate(member.createdAt),
                formatDate(member.updatedAt),
            ];
        });
        const csv = [
            headers.map(escapeCsv).join(","),
            ...rows.map((row) => row.map(escapeCsv).join(",")),
        ].join("\r\n");
        return {
            csv,
            total: orderedMembers.length,
        };
    }
}
export default FamilyTreeService;
//# sourceMappingURL=family-tree.service.js.map