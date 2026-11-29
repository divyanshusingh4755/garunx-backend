import { Types } from "mongoose";
interface JoinRequestHistoryQuery {
    direction?: string;
    status?: string;
    page?: number;
    limit?: number;
}
export declare class FamilyTreeAccessRequestService {
    private static getVerifiedInvitationContacts;
    private static requireMember;
    private static formatJoinRequests;
    static createInvitation(actorId: string, familyMemberId: string, recipient: {
        email?: string;
        phoneNumber?: string;
    }): Promise<{
        requestId: string;
        invitationToken: string;
        expiresAt: Date | null | undefined;
    }>;
    static getPendingInvitations(actorId: string): Promise<{
        _id: Types.ObjectId;
        treeOwnerId: Types.ObjectId;
        familyMemberId: Types.ObjectId | null;
        requesterId: Types.ObjectId | null;
        type: import("../models/family-tree-access-request.model.js").FamilyTreeAccessRequestType;
        status: import("../models/family-tree-access-request.model.js").FamilyTreeAccessRequestStatus;
        direction: string;
        familyMember: {
            _id: Types.ObjectId;
            fullName: string;
            relation: import("../types/enums.js").FamilyRelation;
        } | null;
        invitedEmail: string | null;
        invitedPhoneNumber: string | null;
        canAccept: boolean;
        canReject: boolean;
        expiresAt: Date | null | undefined;
        createdAt: Date;
        updatedAt: Date;
    }[]>;
    static requestToJoin(requesterId: string, treeOwnerId: string, familyMemberId: string): Promise<{
        requestId: string;
        status: import("../models/family-tree-access-request.model.js").FamilyTreeAccessRequestStatus;
    }>;
    static getJoinRequestHistory(actorId: string, query?: JoinRequestHistoryQuery): Promise<{
        data: {
            _id: Types.ObjectId;
            treeOwnerId: Types.ObjectId;
            familyMemberId: Types.ObjectId | null;
            requesterId: Types.ObjectId | null;
            type: string;
            status: string;
            direction: string;
            requester: {
                _id: Types.ObjectId;
                fullName: string | undefined;
            } | null;
            familyMember: {
                _id: Types.ObjectId;
                fullName: string;
                relation: import("../types/enums.js").FamilyRelation;
            } | null;
            requiresMemberSelection: boolean;
            canApprove: boolean;
            canReject: boolean;
            accessEnabled: boolean;
            decidedBy: Types.ObjectId | null;
            decidedAt: Date | null;
            createdAt: Date | undefined;
            updatedAt: Date | undefined;
        }[];
        pagination: {
            currentPage: number;
            totalPages: number;
            totalRequests: number;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    static getPendingRequests(actorId: string): Promise<{
        _id: Types.ObjectId;
        treeOwnerId: Types.ObjectId;
        familyMemberId: Types.ObjectId | null;
        requesterId: Types.ObjectId | null;
        type: string;
        status: string;
        direction: string;
        requester: {
            _id: Types.ObjectId;
            fullName: string | undefined;
        } | null;
        familyMember: {
            _id: Types.ObjectId;
            fullName: string;
            relation: import("../types/enums.js").FamilyRelation;
        } | null;
        requiresMemberSelection: boolean;
        canApprove: boolean;
        canReject: boolean;
        accessEnabled: boolean;
        decidedBy: Types.ObjectId | null;
        decidedAt: Date | null;
        createdAt: Date | undefined;
        updatedAt: Date | undefined;
    }[]>;
    static decideJoinRequest(ownerId: string, requestId: string, decision: "APPROVED" | "REJECTED", confirmedFamilyMemberId?: string): Promise<{
        requestId: string;
        status: "APPROVED" | "REJECTED";
        familyMemberId: string | null;
        accessEnabled: boolean;
    }>;
    private static claimMember;
    static acceptInvitation(actorId: string, input: string | {
        invitationToken?: string;
        requestId?: string;
    }): Promise<{
        success: boolean;
        requestId: string;
        familyMemberId: string;
        linkedUserId: string;
        accessEnabled: boolean;
    }>;
    static rejectInvitation(actorId: string, requestId: string): Promise<{
        requestId: string;
        familyMemberId: string | null;
        status: import("../models/family-tree-access-request.model.js").FamilyTreeAccessRequestStatus;
        decidedAt: Date | null | undefined;
        accessEnabled: boolean;
    }>;
    static activateApprovedJoinRequest(actorId: string, requestId: string): Promise<{
        success: boolean;
        familyMemberId: string;
        linkedUserId: string;
        accessEnabled: boolean;
    }>;
    static validateInvitation(invitationToken: string): Promise<{
        requestId: string;
        valid: boolean;
    }>;
    static requestToJoinDiscoveredTree(requesterId: string, discoveryToken: string): Promise<{
        requestId: string;
        status: import("../models/family-tree-access-request.model.js").FamilyTreeAccessRequestStatus;
    }>;
    static getInvitationHistory(actorId: string, query?: {
        direction?: string;
        status?: string;
        page?: number;
        limit?: number;
    }): Promise<{
        data: {
            _id: Types.ObjectId;
            treeOwnerId: Types.ObjectId;
            familyMemberId: Types.ObjectId | null;
            requesterId: Types.ObjectId | null;
            type: import("../models/family-tree-access-request.model.js").FamilyTreeAccessRequestType;
            status: string;
            direction: string;
            familyMember: {
                _id: Types.ObjectId;
                fullName: string;
                relation: import("../types/enums.js").FamilyRelation;
            } | null;
            invitedEmail: string | null;
            invitedPhoneNumber: string | null;
            canAccept: boolean;
            canReject: boolean;
            expiresAt: Date | null | undefined;
            decidedAt: Date | null;
            createdAt: Date;
            updatedAt: Date;
        }[];
        pagination: {
            currentPage: number;
            totalPages: number;
            totalInvitations: number;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
}
export {};
//# sourceMappingURL=family-tree-access-request.service.d.ts.map