import mongoose, { Types } from "mongoose";
import { type IFamilyMember } from "../models/family-member.model.js";
import { type FamilyTreeActivitySource } from "../models/family-tree-activity.model.js";
import { FamilyEdgeType, FamilyLinkRelation, FamilyRelation, Gender, MemberLifeStatus } from "../types/enums.js";
export interface GetFamilyTreeActivitiesQuery {
    action?: string;
    familyMemberId?: string;
    performedBy?: string;
    bookingId?: string;
    searchTerm?: string;
    page?: number;
    limit?: number;
}
export interface GetFamilyMemberActivitiesQuery {
    searchTerm?: string;
    page?: number;
    limit?: number;
}
export interface GetFamilyMembersQuery {
    search?: string;
    relation?: FamilyRelation;
    gender?: Gender;
    lifeStatus?: MemberLifeStatus;
    page?: number;
    limit?: number;
}
export interface FamilyTreeActorContext {
    ownerId: string;
    actorId: string;
    delegatedCustomerId?: string;
    actorRole: string;
    source: FamilyTreeActivitySource;
    bookingId?: string;
    bookingReference?: string;
}
interface AddFamilyMemberPayload {
    researchRequestId?: string;
    researchAdminNotes?: string;
    fullName: string;
    relation: FamilyRelation;
    relatedToMemberId?: string;
    relationshipToMember?: FamilyLinkRelation;
    gender?: Gender;
    dob?: Date;
    lifeStatus?: MemberLifeStatus;
    dateOfDeath?: Date;
    nativeVillage?: string;
    state?: string;
    district?: string;
    caste?: string;
    gotra?: string;
    designatedPandit?: string;
    visitors?: string[];
    profileImage?: string;
    notes?: string;
}
interface UpdateFamilyMemberPayload {
    fullName?: string;
    gender?: Gender;
    dob?: Date | null;
    lifeStatus?: MemberLifeStatus;
    dateOfDeath?: Date | null;
    nativeVillage?: string;
    state?: string;
    district?: string;
    caste?: string | null;
    gotra?: string | null;
    designatedPandit?: string;
    visitors?: string[];
    profileImage?: string;
    notes?: string;
}
interface FamilyTreeEdge {
    id: string;
    source: string;
    target: string;
    relationType: FamilyEdgeType;
    parentType?: "FATHER" | "MOTHER";
    sourceRelation?: FamilyRelation;
    targetRelation?: FamilyRelation;
    label?: string;
}
interface LinkFamilyRelationshipPayload {
    relatedToMemberId: string;
    relationshipToMember: FamilyLinkRelation;
}
interface UnlinkFamilyRelationshipPayload {
    relationshipToMember: FamilyLinkRelation;
}
declare class FamilyTreeService {
    private static buildActivitySearchFilter;
    private static treeMemberFilter;
    private static wouldCreateAncestorCycle;
    private static createRelationshipLinkedActivity;
    private static validateRelationshipLink;
    private static assertCanReplaceDeletedParent;
    private static linkFamilyRelationship;
    private static unlinkFamilyRelationship;
    private static invalidateFamilyTreeCache;
    private static assertFullSiblingParentProtection;
    private static validateContext;
    private static assertCurrentDelegation;
    private static shouldNotifyOwner;
    private static escapeRegex;
    private static normalizeAuditValue;
    private static valuesAreEqual;
    private static buildChanges;
    private static createActivity;
    private static validateLifeStatus;
    private static populateMember;
    static linkRelationship(context: FamilyTreeActorContext, familyMemberId: string, payload: LinkFamilyRelationshipPayload): Promise<(IFamilyMember & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static unlinkRelationship(context: FamilyTreeActorContext, familyMemberId: string, relatedMemberId: string, payload: UnlinkFamilyRelationshipPayload): Promise<(IFamilyMember & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static addFamilyMember(context: FamilyTreeActorContext, payload: AddFamilyMemberPayload): Promise<(IFamilyMember & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static getUnifiedFamilyTree(actorId: string): Promise<{
        access: {
            type: "OWNER" | "MEMBER" | "NONE";
            hasFamilyTree: boolean;
            ownerId: string | null;
            selfMemberId: string | null;
            canManageAllMembers: boolean;
        };
        familyTree: {
            nodes: ({
                id: string;
                hidden: boolean;
                data: {
                    hidden: boolean;
                    fullName?: never;
                    relation?: never;
                    gender?: never;
                    dob?: never;
                    lifeStatus?: never;
                    dateOfDeath?: never;
                    fatherId?: never;
                    motherId?: never;
                    spouseIds?: never;
                    nativeVillage?: never;
                    state?: never;
                    district?: never;
                    caste?: never;
                    gotra?: never;
                    designatedPandit?: never;
                    visitors?: never;
                    profileImage?: never;
                    notes?: never;
                    audit?: never;
                };
            } | {
                id: string;
                hidden: boolean;
                data: {
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | null;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | null;
                    state: string | null;
                    district: string | null;
                    caste: import("../types/enums.js").Caste | null;
                    gotra: import("../types/enums.js").Gotra | null;
                    designatedPandit: string | null;
                    visitors: string[];
                    profileImage: string | null;
                    notes: string | null;
                    audit: null;
                    hidden?: never;
                };
            } | {
                id: string;
                hidden: boolean;
                data: {
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | undefined;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null | undefined;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | undefined;
                    state: string | undefined;
                    district: string | undefined;
                    caste: import("../types/enums.js").Caste | undefined;
                    gotra: import("../types/enums.js").Gotra | undefined;
                    designatedPandit: string | undefined;
                    visitors: string[];
                    profileImage: string | null | undefined;
                    notes: string | undefined;
                    audit: {
                        createdAt: Date;
                        createdBy: Types.ObjectId;
                        updatedAt: Date;
                        updatedBy: Types.ObjectId | null | undefined;
                        source: import("../types/enums.js").FamilyMemberSource;
                        bookingId: Types.ObjectId | null | undefined;
                        bookingReference: string | null | undefined;
                    };
                    hidden?: never;
                };
            } | {
                data: {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    hidden: boolean;
                    fullName?: never;
                    relation?: never;
                    gender?: never;
                    dob?: never;
                    lifeStatus?: never;
                    dateOfDeath?: never;
                    fatherId?: never;
                    motherId?: never;
                    spouseIds?: never;
                    nativeVillage?: never;
                    state?: never;
                    district?: never;
                    caste?: never;
                    gotra?: never;
                    designatedPandit?: never;
                    visitors?: never;
                    profileImage?: never;
                    notes?: never;
                    audit?: never;
                } | {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | null;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | null;
                    state: string | null;
                    district: string | null;
                    caste: import("../types/enums.js").Caste | null;
                    gotra: import("../types/enums.js").Gotra | null;
                    designatedPandit: string | null;
                    visitors: string[];
                    profileImage: string | null;
                    notes: string | null;
                    audit: null;
                    hidden?: never;
                } | {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    hidden: boolean;
                    fullName?: never;
                    relation?: never;
                    gender?: never;
                    dob?: never;
                    lifeStatus?: never;
                    dateOfDeath?: never;
                    fatherId?: never;
                    motherId?: never;
                    spouseIds?: never;
                    nativeVillage?: never;
                    state?: never;
                    district?: never;
                    caste?: never;
                    gotra?: never;
                    designatedPandit?: never;
                    visitors?: never;
                    profileImage?: never;
                    notes?: never;
                    audit?: never;
                } | {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | undefined;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null | undefined;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | undefined;
                    state: string | undefined;
                    district: string | undefined;
                    caste: import("../types/enums.js").Caste | undefined;
                    gotra: import("../types/enums.js").Gotra | undefined;
                    designatedPandit: string | undefined;
                    visitors: string[];
                    profileImage: string | null | undefined;
                    notes: string | undefined;
                    audit: {
                        createdAt: Date;
                        createdBy: Types.ObjectId;
                        updatedAt: Date;
                        updatedBy: Types.ObjectId | null | undefined;
                        source: import("../types/enums.js").FamilyMemberSource;
                        bookingId: Types.ObjectId | null | undefined;
                        bookingReference: string | null | undefined;
                    };
                    hidden?: never;
                };
                id: string;
                hidden: boolean;
            })[];
            edges: FamilyTreeEdge[];
            selfMember: {
                id: string;
                fullName: string;
                relation: FamilyRelation;
            };
            rootMembers: {
                id: string;
                fullName: string;
                relation: FamilyRelation;
            }[];
            totalMembers: number;
            derivedRelationships: import("../utils/family-relationships.js").DerivedRelationship[];
            integrity: {
                isValid: boolean;
                errorCount: number;
                warningCount: number;
                issues: import("../utils/family-tree-integrity.js").IntegrityIssue[];
            };
        } | {
            nodes: ({
                id: string;
                hidden: boolean;
                data: {
                    hidden: boolean;
                    fullName?: never;
                    relation?: never;
                    gender?: never;
                    dob?: never;
                    lifeStatus?: never;
                    dateOfDeath?: never;
                    fatherId?: never;
                    motherId?: never;
                    spouseIds?: never;
                    nativeVillage?: never;
                    state?: never;
                    district?: never;
                    caste?: never;
                    gotra?: never;
                    designatedPandit?: never;
                    visitors?: never;
                    profileImage?: never;
                    notes?: never;
                    audit?: never;
                };
            } | {
                id: string;
                hidden: boolean;
                data: {
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | null;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | null;
                    state: string | null;
                    district: string | null;
                    caste: import("../types/enums.js").Caste | null;
                    gotra: import("../types/enums.js").Gotra | null;
                    designatedPandit: string | null;
                    visitors: string[];
                    profileImage: string | null;
                    notes: string | null;
                    audit: null;
                    hidden?: never;
                };
            } | {
                id: string;
                hidden: boolean;
                data: {
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | undefined;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null | undefined;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | undefined;
                    state: string | undefined;
                    district: string | undefined;
                    caste: import("../types/enums.js").Caste | undefined;
                    gotra: import("../types/enums.js").Gotra | undefined;
                    designatedPandit: string | undefined;
                    visitors: string[];
                    profileImage: string | null | undefined;
                    notes: string | undefined;
                    audit: {
                        createdAt: Date;
                        createdBy: Types.ObjectId;
                        updatedAt: Date;
                        updatedBy: Types.ObjectId | null | undefined;
                        source: import("../types/enums.js").FamilyMemberSource;
                        bookingId: Types.ObjectId | null | undefined;
                        bookingReference: string | null | undefined;
                    };
                    hidden?: never;
                };
            } | {
                data: {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    hidden: boolean;
                    fullName?: never;
                    relation?: never;
                    gender?: never;
                    dob?: never;
                    lifeStatus?: never;
                    dateOfDeath?: never;
                    fatherId?: never;
                    motherId?: never;
                    spouseIds?: never;
                    nativeVillage?: never;
                    state?: never;
                    district?: never;
                    caste?: never;
                    gotra?: never;
                    designatedPandit?: never;
                    visitors?: never;
                    profileImage?: never;
                    notes?: never;
                    audit?: never;
                } | {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | null;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | null;
                    state: string | null;
                    district: string | null;
                    caste: import("../types/enums.js").Caste | null;
                    gotra: import("../types/enums.js").Gotra | null;
                    designatedPandit: string | null;
                    visitors: string[];
                    profileImage: string | null;
                    notes: string | null;
                    audit: null;
                    hidden?: never;
                } | {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    hidden: boolean;
                    fullName?: never;
                    relation?: never;
                    gender?: never;
                    dob?: never;
                    lifeStatus?: never;
                    dateOfDeath?: never;
                    fatherId?: never;
                    motherId?: never;
                    spouseIds?: never;
                    nativeVillage?: never;
                    state?: never;
                    district?: never;
                    caste?: never;
                    gotra?: never;
                    designatedPandit?: never;
                    visitors?: never;
                    profileImage?: never;
                    notes?: never;
                    audit?: never;
                } | {
                    displayRelation: string | undefined;
                    permissions: import("./family-tree-permissions.service.js").FamilyTreeNodePermissions;
                    fullName: string;
                    relation: FamilyRelation;
                    gender: Gender | undefined;
                    dob: Date | undefined;
                    lifeStatus: MemberLifeStatus;
                    dateOfDeath: Date | null | undefined;
                    fatherId: string | null;
                    motherId: string | null;
                    spouseIds: string[];
                    nativeVillage: string | undefined;
                    state: string | undefined;
                    district: string | undefined;
                    caste: import("../types/enums.js").Caste | undefined;
                    gotra: import("../types/enums.js").Gotra | undefined;
                    designatedPandit: string | undefined;
                    visitors: string[];
                    profileImage: string | null | undefined;
                    notes: string | undefined;
                    audit: {
                        createdAt: Date;
                        createdBy: Types.ObjectId;
                        updatedAt: Date;
                        updatedBy: Types.ObjectId | null | undefined;
                        source: import("../types/enums.js").FamilyMemberSource;
                        bookingId: Types.ObjectId | null | undefined;
                        bookingReference: string | null | undefined;
                    };
                    hidden?: never;
                };
                id: string;
                hidden: boolean;
            })[];
            edges: FamilyTreeEdge[];
            selfMember: {
                id: string;
                fullName: string;
                relation: FamilyRelation;
            } | null;
            rootMembers: {
                id: string;
                fullName: string;
                relation: FamilyRelation;
            }[];
            totalMembers: number;
            derivedRelationships: import("../utils/family-relationships.js").DerivedRelationship[];
            integrity: {
                isValid: boolean;
                errorCount: number;
                warningCount: number;
                issues: import("../utils/family-tree-integrity.js").IntegrityIssue[];
            };
        };
    }>;
    static getFamilyTree(ownerId: string, bypassCache?: boolean): Promise<{
        nodes: ({
            id: string;
            hidden: boolean;
            data: {
                hidden: boolean;
                fullName?: never;
                relation?: never;
                gender?: never;
                dob?: never;
                lifeStatus?: never;
                dateOfDeath?: never;
                fatherId?: never;
                motherId?: never;
                spouseIds?: never;
                nativeVillage?: never;
                state?: never;
                district?: never;
                caste?: never;
                gotra?: never;
                designatedPandit?: never;
                visitors?: never;
                profileImage?: never;
                notes?: never;
                audit?: never;
            };
        } | {
            id: string;
            hidden: boolean;
            data: {
                fullName: string;
                relation: FamilyRelation;
                gender: Gender | undefined;
                dob: Date | undefined;
                lifeStatus: MemberLifeStatus;
                dateOfDeath: Date | null | undefined;
                fatherId: string | null;
                motherId: string | null;
                spouseIds: string[];
                nativeVillage: string | undefined;
                state: string | undefined;
                district: string | undefined;
                caste: import("../types/enums.js").Caste | undefined;
                gotra: import("../types/enums.js").Gotra | undefined;
                designatedPandit: string | undefined;
                visitors: string[];
                profileImage: string | null | undefined;
                notes: string | undefined;
                audit: {
                    createdAt: Date;
                    createdBy: Types.ObjectId;
                    updatedAt: Date;
                    updatedBy: Types.ObjectId | null | undefined;
                    source: import("../types/enums.js").FamilyMemberSource;
                    bookingId: Types.ObjectId | null | undefined;
                    bookingReference: string | null | undefined;
                };
                hidden?: never;
            };
        })[];
        edges: FamilyTreeEdge[];
        selfMember: {
            id: string;
            fullName: string;
            relation: FamilyRelation;
        } | null;
        rootMembers: {
            id: string;
            fullName: string;
            relation: FamilyRelation;
        }[];
        totalMembers: number;
        derivedRelationships: import("../utils/family-relationships.js").DerivedRelationship[];
        integrity: {
            isValid: boolean;
            errorCount: number;
            warningCount: number;
            issues: import("../utils/family-tree-integrity.js").IntegrityIssue[];
        };
    }>;
    static getSharedFamilyTree(actorId: string): Promise<{
        nodes: ({
            id: string;
            hidden: boolean;
            data: {
                hidden: boolean;
                fullName?: never;
                relation?: never;
                gender?: never;
                dob?: never;
                lifeStatus?: never;
                dateOfDeath?: never;
                fatherId?: never;
                motherId?: never;
                spouseIds?: never;
                nativeVillage?: never;
                state?: never;
                district?: never;
                caste?: never;
                gotra?: never;
                designatedPandit?: never;
                visitors?: never;
                profileImage?: never;
                notes?: never;
                audit?: never;
            };
        } | {
            id: string;
            hidden: boolean;
            data: {
                fullName: string;
                relation: FamilyRelation;
                gender: Gender | undefined;
                dob: Date | null;
                lifeStatus: MemberLifeStatus;
                dateOfDeath: Date | null;
                fatherId: string | null;
                motherId: string | null;
                spouseIds: string[];
                nativeVillage: string | null;
                state: string | null;
                district: string | null;
                caste: import("../types/enums.js").Caste | null;
                gotra: import("../types/enums.js").Gotra | null;
                designatedPandit: string | null;
                visitors: string[];
                profileImage: string | null;
                notes: string | null;
                audit: null;
                hidden?: never;
            };
        })[];
        edges: FamilyTreeEdge[];
        selfMember: {
            id: string;
            fullName: string;
            relation: FamilyRelation;
        };
        rootMembers: {
            id: string;
            fullName: string;
            relation: FamilyRelation;
        }[];
        totalMembers: number;
        derivedRelationships: import("../utils/family-relationships.js").DerivedRelationship[];
        integrity: {
            isValid: boolean;
            errorCount: number;
            warningCount: number;
            issues: import("../utils/family-tree-integrity.js").IntegrityIssue[];
        };
    }>;
    static getFamilyMembers(ownerId: string, query: GetFamilyMembersQuery, bypassCache?: boolean): Promise<{
        familyMembers: (IFamilyMember & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        pagination: {
            currentPage: number;
            totalPages: number;
            totalMembers: number;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    static getDeletedFamilyMembers(ownerId: string, query: GetFamilyMembersQuery, context?: FamilyTreeActorContext): Promise<{
        familyMembers: (IFamilyMember & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        pagination: {
            currentPage: number;
            totalPages: number;
            totalMembers: number;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    static getFamilyMemberById(ownerId: string, familyMemberId: string, bypassCache?: boolean): Promise<{
        children: (IFamilyMember & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        audit: {
            createdAt: Date;
            createdBy: Types.ObjectId;
            updatedAt: Date;
            updatedBy: Types.ObjectId | null | undefined;
            source: import("../types/enums.js").FamilyMemberSource;
            bookingId: Types.ObjectId | null | undefined;
            bookingReference: string | null | undefined;
        };
        ownerId: Types.ObjectId;
        linkedUserId?: Types.ObjectId | null;
        createdBy: Types.ObjectId;
        updatedBy?: Types.ObjectId | null;
        source: import("../types/enums.js").FamilyMemberSource;
        sourceBookingId?: Types.ObjectId | null;
        sourceBookingReference?: string | null;
        isDeleted: boolean;
        deletedAt?: Date | null;
        deletedBy?: Types.ObjectId | null;
        deletionReason?: string | null;
        fullName: string;
        relation: FamilyRelation;
        gender?: Gender;
        dob?: Date;
        lifeStatus: MemberLifeStatus;
        dateOfDeath?: Date | null;
        fatherId?: Types.ObjectId | null;
        motherId?: Types.ObjectId | null;
        spouseIds: Types.ObjectId[];
        treeOwnerIds?: Types.ObjectId[];
        nativeVillage?: string;
        state?: string;
        district?: string;
        caste?: import("../types/enums.js").Caste;
        gotra?: import("../types/enums.js").Gotra;
        designatedPandit?: string;
        visitors: string[];
        profileImage?: string | null;
        notes?: string;
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: mongoose.Collection;
        db: mongoose.Connection;
        errors?: mongoose.Error.ValidationError;
        isNew: boolean;
        schema: mongoose.Schema;
        __v: number;
    }>;
    static updateFamilyMember(context: FamilyTreeActorContext, familyMemberId: string, payload: UpdateFamilyMemberPayload): Promise<(IFamilyMember & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static deleteFamilyMember(context: FamilyTreeActorContext, familyMemberId: string, reason: string): Promise<{
        id: Types.ObjectId;
        fullName: string;
        deletedAt: Date;
        deletedBy: Types.ObjectId;
        reason: string;
    }>;
    static getFamilyTreeActivities(ownerId: string, query: GetFamilyTreeActivitiesQuery): Promise<{
        activities: (import("../models/family-tree-activity.model.js").IFamilyTreeActivity & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        pagination: {
            currentPage: number;
            totalPages: number;
            totalActivities: number;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    static getFamilyMemberActivities(ownerId: string, familyMemberId: string, query: GetFamilyMemberActivitiesQuery): Promise<{
        familyMember: IFamilyMember & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        };
        activities: (import("../models/family-tree-activity.model.js").IFamilyTreeActivity & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        pagination: {
            currentPage: number;
            totalPages: number;
            totalActivities: number;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    private static assertParentWasNotReplaced;
    private static assertCanRestoreFamilyMember;
    static restoreFamilyMember(context: FamilyTreeActorContext, familyMemberId: string, reason?: string): Promise<never>;
    static exportFamilyMembersToCsv(ownerId: string, memberIds: string[]): Promise<{
        csv: string;
        total: number;
    }>;
}
export default FamilyTreeService;
//# sourceMappingURL=family-tree.service.d.ts.map