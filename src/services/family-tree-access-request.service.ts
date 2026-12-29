import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { DOMAIN_EVENTS, type DomainEventType } from "../events/domain-events.js";
import { OutboxService } from "./outbox.service.js";
import { createHash, randomBytes } from "node:crypto";
import { Types, type QueryFilter } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { FamilyTreeAccessRequest, type IFamilyTreeAccessRequest } from "../models/family-tree-access-request.model.js";
import { User } from "../models/user.model.js";
import mongoose from "mongoose";
import type { ClientSession } from "mongoose";
import { FamilyTreeDiscoveryToken } from "../models/family-tree-discovery-token.model.js";
import { escapeRegex } from "../utils/escapeRegex.js";

interface JoinRequestHistoryQuery {
    direction?: string;
    status?: string;
    searchTerm?: string;
    page?: number;
    limit?: number;
}

interface InvitationHistoryQuery {
    direction?: string;
    status?: string;
    searchTerm?: string;
    page?: number;
    limit?: number;
}

interface VisibleAccessRequestSearchFields {
    requestId?: string;
    type?: string;
    status?: string;
    direction?: string;

    sender?: {
        fullName?: string | null;
    } | null;

    receiver?: {
        fullName?: string | null;
    } | null;

    requester?: {
        fullName?: string | null;
    } | null;

    familyMember?: {
        fullName?: string | null;
        relation?: string | null;
    } | null;

    invitedEmail?: string | null;
    invitedPhoneNumber?: string | null;
}

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const objectId = (value: string, field: string): Types.ObjectId => {
    if (!Types.ObjectId.isValid(value)) {
        throw new Error(`Invalid ${field}`);
    }

    return new Types.ObjectId(value);
};

const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export class FamilyTreeAccessRequestService {
    private static async invalidateTreeCaches(...ownerIds: string[]): Promise<void> {
        await Promise.all([...new Set(ownerIds)].flatMap(ownerId => [
            RedisCacheService.delete(CacheKeys.familyTree(ownerId)),
            RedisCacheService.deleteByPattern(CacheKeys.familyMemberListPattern(ownerId)),
            RedisCacheService.deleteByPattern(CacheKeys.familyMemberDetailPattern(ownerId)),
        ]));
    }

    private static normalizeSearchTerm(
        searchTerm?: string
    ): string {
        const normalizedSearchTerm =
            searchTerm?.trim() ?? "";

        if (normalizedSearchTerm.length > 120) {
            throw new Error(
                "Search term cannot exceed 120 characters"
            );
        }

        return normalizedSearchTerm;
    }

    private static buildJoinRequestSearchFilter(
        userId: Types.ObjectId,
        searchTerm: string
    ): QueryFilter<IFamilyTreeAccessRequest> {

        const regex = new RegExp(
            escapeRegex(
                searchTerm.replace(/\s+/g, "_")
            ),
            "i"
        );

        const conditions:
            QueryFilter<IFamilyTreeAccessRequest>[] = [
                {
                    status: regex,
                },
                {
                    type: regex,
                },
            ];

        // Exact request ID.
        if (/^[a-fA-F0-9]{24}$/.test(searchTerm)) {
            conditions.push({
                _id: new Types.ObjectId(searchTerm),
            });
        }

        // Direction is derived relative to the actor.
        if (regex.test("INCOMING")) {
            conditions.push({
                treeOwnerId: userId,
            });
        }

        if (regex.test("OUTGOING")) {
            conditions.push({
                requesterId: userId,
                treeOwnerId: {
                    $ne: userId,
                },
            });
        }

        return {
            $or: conditions,
        };
    }

    private static buildInvitationSearchFilter(
        userId: Types.ObjectId,
        searchTerm: string,
        contacts: {
            email: string | null;
            phoneNumber: string | null;
        },
        now: Date
    ): QueryFilter<IFamilyTreeAccessRequest> {

        const regex = new RegExp(
            escapeRegex(searchTerm),
            "i"
        );

        const enumRegex = new RegExp(
            escapeRegex(
                searchTerm.replace(/\s+/g, "_")
            ),
            "i"
        );

        const conditions:
            QueryFilter<IFamilyTreeAccessRequest>[] = [
                {
                    type: enumRegex,
                },
                {
                    status: {
                        $in: ["APPROVED", "REJECTED"].filter(
                            status => enumRegex.test(status)
                        ),
                    },
                },
            ];

        // Exact invitation request ID.
        if (/^[a-fA-F0-9]{24}$/.test(searchTerm)) {
            conditions.push({
                _id: new Types.ObjectId(searchTerm),
            });
        }

        // Search the effective status rather than
        // only the persisted MongoDB status.
        if (enumRegex.test("PENDING")) {
            conditions.push({
                status: "PENDING",
                invitationExpiresAt: {
                    $gt: now,
                },
            });
        }

        if (enumRegex.test("EXPIRED")) {
            conditions.push({
                status: "PENDING",
                invitationExpiresAt: {
                    $lte: now,
                },
            });
        }

        // Direction relative to authenticated actor.
        if (enumRegex.test("OUTGOING")) {
            conditions.push({
                treeOwnerId: userId,
            });
        }

        if (enumRegex.test("INCOMING")) {
            conditions.push({
                treeOwnerId: {
                    $ne: userId,
                },
            });
        }

        // Outgoing invitation contacts are visible
        // to the authenticated tree owner.
        conditions.push({
            treeOwnerId: userId,

            $or: [
                {
                    invitedEmail: regex,
                },
                {
                    invitedPhoneNumber: regex,
                },
            ],
        });

        // Incoming contact fields are visible only
        // when they match the actor's current contacts.
        if (
            contacts.email &&
            regex.test(contacts.email)
        ) {
            conditions.push({
                treeOwnerId: {
                    $ne: userId,
                },
                invitedEmail: contacts.email,
            });
        }

        if (
            contacts.phoneNumber &&
            regex.test(contacts.phoneNumber)
        ) {
            conditions.push({
                treeOwnerId: {
                    $ne: userId,
                },
                invitedPhoneNumber:
                    contacts.phoneNumber,
            });
        }

        return {
            $or: conditions,
        };
    }

    private static filterVisibleAccessRequests<
        T extends VisibleAccessRequestSearchFields
    >(
        requests: T[],
        searchTerm: string
    ): T[] {

        if (!searchTerm) {
            return requests;
        }

        const normalizedSearch =
            searchTerm.toLowerCase();

        const normalizedEnumSearch =
            normalizedSearch.replace(/\s+/g, "_");

        return requests.filter(request => {
            const textFields = [
                request.requestId,
                request.sender?.fullName,
                request.receiver?.fullName,
                request.requester?.fullName,
                request.familyMember?.fullName,
                request.invitedEmail,
                request.invitedPhoneNumber,
            ];

            const enumFields = [
                request.type,
                request.status,
                request.direction,
                request.familyMember?.relation,
            ];

            const matchesText = textFields.some(
                value =>
                    typeof value === "string" &&
                    value.toLowerCase().includes(
                        normalizedSearch
                    )
            );

            const matchesEnum = enumFields.some(
                value =>
                    typeof value === "string" &&
                    value.toLowerCase().includes(
                        normalizedEnumSearch
                    )
            );

            return matchesText || matchesEnum;
        });
    }

    private static async emitAccessEvent(requestId: string, eventType: DomainEventType, session: ClientSession) {
        await OutboxService.createEvent({
            eventType, eventId: eventType + ":" + requestId, aggregateType: "FAMILY_TREE_ACCESS_REQUEST",
            aggregateId: requestId, payload: { requestId }, session,
        });
    }

    private static async createAccessRequest(data: Partial<IFamilyTreeAccessRequest>, eventType: DomainEventType) {
        const session = await mongoose.startSession();
        try {
            return await session.withTransaction(async () => {
                const [request] = await FamilyTreeAccessRequest.create([data], { session });
                if (!request) throw new Error("Failed to create family tree access request");
                await this.emitAccessEvent(request._id.toString(), eventType, session);
                return request;
            });
        } finally {
            await session.endSession();
        }
    }

    private static getVerifiedInvitationContacts(
        user: {
            email?: string | null;
            isEmailVerified?: boolean;
            phoneNumber?: string | null;
            verifiedPhoneNumber?: string | null;
        },
    ) {
        const email = user.email?.trim().toLowerCase();
        const phoneNumber = user.phoneNumber?.trim();

        return {
            email: email || null,
            phoneNumber: phoneNumber || null,
        };
    }

    private static invitationContactConditions(contacts: { email: string | null; phoneNumber: string | null }): QueryFilter<IFamilyTreeAccessRequest>[] {
        const conditions: QueryFilter<IFamilyTreeAccessRequest>[] = [];
        if (contacts.email) conditions.push({ invitedEmail: contacts.email, invitedPhoneNumber: null });
        if (contacts.phoneNumber) conditions.push({ invitedEmail: null, invitedPhoneNumber: contacts.phoneNumber });
        if (contacts.email && contacts.phoneNumber) conditions.push({ invitedEmail: contacts.email, invitedPhoneNumber: contacts.phoneNumber });
        return conditions;
    }

    private static async requireMember(treeOwnerId: string, familyMemberId: string) {
        const member = await FamilyMember.findOne({
            _id: objectId(familyMemberId, "family member ID"),
            ownerId: objectId(treeOwnerId, "tree owner ID"),
            isDeleted: false,
        });

        if (!member) {
            throw new Error("Family member not found");
        }

        if (member.linkedUserId) {
            throw new Error("Family member already linked to an account");
        }

        return member;
    }

    private static async getRequestUserMap(userIds: Array<Types.ObjectId | null | undefined>) {
        const uniqueIds = [...new Set(userIds.filter((id): id is Types.ObjectId => id !== null && id !== undefined).map((id) => id.toString()))];

        const users = await User.find({
            _id: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) },
        })
            .select("_id fullName isActive isOtpVerified")
            .lean();

        return new Map(users.map((user) => [user._id.toString(), user]));
    }

    private static formatRequestUser(
        user?: { _id: Types.ObjectId; fullName?: string | null; } | null,
    ) {
        if (!user) {
            return null;
        }

        return {
            _id: user._id,
            fullName: user.fullName ?? null,
        };
    }

    private static async formatJoinRequests(
        actorId: string,
        requests: Array<{
            _id: Types.ObjectId;
            treeOwnerId: Types.ObjectId;
            familyMemberId?: Types.ObjectId | null;
            requesterId?: Types.ObjectId | null;
            createdBy?: Types.ObjectId | null;
            type: string;
            status: string;
            decidedBy?: Types.ObjectId | null;
            decidedAt?: Date | null;
            createdAt?: Date;
            updatedAt?: Date;
        }>,
    ) {
        const memberIds = requests.flatMap((request) => request.familyMemberId ? [request.familyMemberId] : []);

        const [userMap, members] = await Promise.all([
            this.getRequestUserMap(requests.flatMap((request) => [request.createdBy, request.requesterId, request.treeOwnerId])),
            FamilyMember.find({
                _id: { $in: memberIds },
                isDeleted: false,
            })
                .select(
                    "_id ownerId fullName relation linkedUserId",
                )
                .lean(),
        ]);

        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));

        return requests.map((request) => {
            const isIncoming = request.treeOwnerId.toString() === actorId;
            const isPending = request.status === "PENDING";
            const requester = request.requesterId ? userMap.get(request.requesterId.toString()) : undefined;
            const member = request.familyMemberId ? memberMap.get(request.familyMemberId.toString()) : undefined;
            const memberBelongsToTree = Boolean(member && member.ownerId.toString() === request.treeOwnerId.toString());
            const memberAvailable = Boolean(memberBelongsToTree && member && !member.linkedUserId);
            const accessEnabled = Boolean(request.status === "APPROVED" && memberBelongsToTree && request.requesterId && member?.linkedUserId?.toString() === request.requesterId.toString());
            const requesterEligible = Boolean(requester?.isActive && requester?.isOtpVerified);
            const canViewMember = memberBelongsToTree && (isIncoming || accessEnabled);
            const senderId = request.createdBy ?? request.requesterId ?? null;
            const sender = senderId ? this.formatRequestUser(userMap.get(senderId.toString())) : null;

            // Preserve discovery privacy. The outgoing requester cannot view the tree owner's profile before approval.
            const canViewReceiver = isIncoming || accessEnabled;
            const receiver = canViewReceiver ? this.formatRequestUser(userMap.get(request.treeOwnerId.toString())) : null;

            return {
                _id: request._id,
                requestId: request._id.toString(),
                treeOwnerId: request.treeOwnerId,
                createdBy: senderId,
                familyMemberId: request.familyMemberId ?? null,
                requesterId: request.requesterId ?? null,
                type: request.type,
                status: request.status,
                direction: isIncoming ? "INCOMING" : "OUTGOING",
                sender,
                receiver,
                // Retained for backward compatibility.
                requester: this.formatRequestUser(requester),
                familyMember: canViewMember && member
                    ? {
                        _id: member._id,
                        fullName: member.fullName,
                        relation: member.relation,
                    }
                    : null,

                requiresMemberSelection: Boolean(isPending && !request.familyMemberId),
                canAccept: false,
                canApprove: Boolean(
                    isIncoming &&
                    isPending &&
                    requesterEligible &&
                    request.requesterId?.toString() !==
                    actorId &&
                    (
                        !request.familyMemberId ||
                        memberAvailable
                    ),
                ),

                canReject: Boolean(isIncoming && isPending),
                accessEnabled,
                decidedBy: request.decidedBy ?? null,
                decidedAt: request.decidedAt ?? null,
                createdAt: request.createdAt,
                updatedAt: request.updatedAt,
            };
        });
    }

    static async createInvitation(actorId: string, familyMemberId: string, recipient: { email?: string; phoneNumber?: string; }) {
        const member = await FamilyMember.findOne({
            _id: objectId(familyMemberId, "family member ID"),
            ownerId: objectId(actorId, "authenticated user ID"),
            isDeleted: false,
        });

        if (!member) {
            throw new Error("Family member not found or access denied");
        }

        if (member.linkedUserId) {
            throw new Error("Family member already linked to an account");
        }

        const existing = await FamilyTreeAccessRequest.exists({
            treeOwnerId: member.ownerId,
            familyMemberId: member._id,
            type: "INVITATION",
            status: "PENDING",
            invitationExpiresAt: { $gt: new Date() },
        });

        if (existing) {
            throw new Error("An active pending invitation already exists");
        }

        const invitedEmail = recipient.email?.trim().toLowerCase() || null;
        const invitedPhoneNumber = recipient.phoneNumber?.trim() || null;

        if (!invitedEmail && !invitedPhoneNumber) {
            throw new Error("Invitation recipient email or phone number is required");
        }

        const invitationToken = randomBytes(32).toString("hex");

        const request = await this.createAccessRequest({
            treeOwnerId: member.ownerId,
            familyMemberId: member._id,
            type: "INVITATION",
            status: "PENDING",
            invitationTokenHash: hashToken(invitationToken),
            invitationExpiresAt: new Date(Date.now() + INVITATION_LIFETIME_MS),
            createdBy: objectId(actorId, "authenticated user ID"),
            invitedEmail,
            invitedPhoneNumber,
        }, DOMAIN_EVENTS.FAMILY_TREE_INVITATION_CREATED);

        return {
            requestId: request._id.toString(),
            invitationToken,
            expiresAt: request.invitationExpiresAt,
        };
    }

    static async getPendingInvitations(
        actorId: string,
        searchTerm = ""
    ) {
        const userId = objectId(actorId, "authenticated user ID");
        const normalizedSearchTerm =
            this.normalizeSearchTerm(searchTerm);

        const user = await User.findOne({
            _id: userId,
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id email isEmailVerified phoneNumber verifiedPhoneNumber")
            .lean();

        if (!user) {
            throw new Error("Verified active account required");
        }

        const contacts = this.getVerifiedInvitationContacts(user);

        const recipientConditions = this.invitationContactConditions(contacts);

        const conditions = [{ treeOwnerId: userId }, ...recipientConditions,];

        const invitations = await FamilyTreeAccessRequest.find({
            type: "INVITATION",
            status: "PENDING",
            invitationExpiresAt: { $gt: new Date() },
            $or: conditions,
        })
            .select(
                "_id treeOwnerId familyMemberId requesterId createdBy type status invitedEmail invitedPhoneNumber invitationExpiresAt createdAt updatedAt",
            )
            .sort({
                createdAt: -1,
                _id: -1,
            })
            .lean();

        const existingTree = await FamilyMember.exists({ ownerId: userId, isDeleted: false });
        const existingLink = await FamilyMember.exists({ linkedUserId: userId });
        const memberIds = invitations.flatMap((invitation) => invitation.familyMemberId ? [invitation.familyMemberId] : []);

        const members = await FamilyMember.find({
            _id: { $in: memberIds },
            isDeleted: false,
            linkedUserId: null,
        })
            .select("_id ownerId fullName relation")
            .lean();

        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));
        const userMap = await this.getRequestUserMap([
            userId,
            ...invitations.flatMap((invitation) => [invitation.createdBy, invitation.treeOwnerId, invitation.requesterId]),
        ]);

        const data = invitations.flatMap((invitation) => {
            const isOutgoing = invitation.treeOwnerId.toString() === userId.toString();
            const member = invitation.familyMemberId ? memberMap.get(invitation.familyMemberId.toString()) : undefined;
            const memberAvailable = Boolean(member && member.ownerId.toString() === invitation.treeOwnerId.toString());
            const emailMatches = Boolean(contacts.email && invitation.invitedEmail === contacts.email);
            const phoneMatches = Boolean(contacts.phoneNumber && invitation.invitedPhoneNumber === contacts.phoneNumber);
            const isIncoming = !isOutgoing && ((emailMatches || phoneMatches) && (!invitation.invitedEmail || emailMatches) && (!invitation.invitedPhoneNumber || phoneMatches));
            if (!isOutgoing && !isIncoming) {
                return [];
            }

            const senderId = invitation.createdBy ?? invitation.treeOwnerId;
            const receiverId = invitation.requesterId ?? (isIncoming ? userId : null);
            const sender = this.formatRequestUser(userMap.get(senderId.toString()));
            const receiver = receiverId ? this.formatRequestUser(userMap.get(receiverId.toString())) : null;

            return [
                {
                    _id: invitation._id,
                    requestId: invitation._id.toString(),
                    treeOwnerId: invitation.treeOwnerId,
                    createdBy: senderId,
                    familyMemberId: invitation.familyMemberId ?? null,
                    requesterId: invitation.requesterId ?? null,
                    type: invitation.type,
                    status: invitation.status,
                    direction: isOutgoing ? "OUTGOING" : "INCOMING",
                    sender,
                    receiver,
                    familyMember:
                        memberAvailable && member
                            ? {
                                _id: member._id,
                                fullName: member.fullName,
                                relation: member.relation,
                            }
                            : null,

                    invitedEmail: isOutgoing || emailMatches ? invitation.invitedEmail ?? null : null,
                    invitedPhoneNumber: isOutgoing || phoneMatches ? invitation.invitedPhoneNumber ?? null : null,
                    canAccept: Boolean(isIncoming && memberAvailable && !existingTree && !existingLink),
                    canApprove: false,
                    canReject: isIncoming,
                    expiresAt: invitation.invitationExpiresAt,
                    createdAt: invitation.createdAt,
                    updatedAt: invitation.updatedAt,
                },
            ];
        });

        return this.filterVisibleAccessRequests(
            data,
            normalizedSearchTerm
        );
    }

    static async requestToJoin(requesterId: string, treeOwnerId: string, familyMemberId: string) {
        if (requesterId === treeOwnerId) {
            throw new Error("You already own this family tree");
        }

        const requester = await User.findOne({
            _id: objectId(requesterId, "requester ID"),
            isActive: true,
            isOtpVerified: true,
        }).select("_id").lean();

        if (!requester) {
            throw new Error("Verified account required");
        }

        await this.requireMember(treeOwnerId, familyMemberId);

        const existing = await FamilyTreeAccessRequest.exists({
            familyMemberId: objectId(familyMemberId, "family member ID"),
            requesterId: requester._id,
            type: "JOIN_REQUEST",
            status: "PENDING",
        });

        if (existing) {
            throw new Error("Join request already pending");
        }

        const request = await this.createAccessRequest({
            treeOwnerId: objectId(treeOwnerId, "tree owner ID"),
            familyMemberId: objectId(familyMemberId, "family member ID"),
            requesterId: requester._id,
            type: "JOIN_REQUEST",
            status: "PENDING",
            createdBy: requester._id,
        }, DOMAIN_EVENTS.FAMILY_TREE_JOIN_REQUESTED);

        return {
            requestId: request._id.toString(),
            status: request.status,
        };
    }

    static async getJoinRequestHistory(actorId: string, query: JoinRequestHistoryQuery = {}) {
        const userId = objectId(actorId, "authenticated user ID");
        const direction = query.direction ?? "ALL";
        const status = query.status ?? "ALL";
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const normalizedSearchTerm =
            this.normalizeSearchTerm(query.searchTerm);

        if (!["ALL", "INCOMING", "OUTGOING"].includes(direction)) {
            throw new Error("Invalid direction");
        }

        if (!["ALL", "PENDING", "APPROVED", "REJECTED"].includes(status)) {
            throw new Error("Invalid status");
        }

        if (!Number.isSafeInteger(page) || page < 1) {
            throw new Error("Invalid page");
        }

        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
            throw new Error("Invalid limit");
        }

        const skip = (page - 1) * limit;

        if (!Number.isSafeInteger(skip)) {
            throw new Error("Invalid pagination");
        }

        const actor = await User.exists({ _id: userId, isActive: true, isOtpVerified: true });
        if (!actor) {
            throw new Error("Verified active account required");
        }

        const directionFilter = direction === "INCOMING"
            ? {
                treeOwnerId: userId,
            }
            : direction === "OUTGOING"
                ? {
                    requesterId: userId,
                }
                : {
                    $or: [
                        { treeOwnerId: userId },
                        { requesterId: userId },
                    ],
                };

        const statusFilter = status === "ALL" ? {} : { status };
        const filter:
            QueryFilter<IFamilyTreeAccessRequest> = {
            type: "JOIN_REQUEST",
            ...directionFilter,
            ...statusFilter,
        };

        if (normalizedSearchTerm) {
            filter.$and = [
                this.buildJoinRequestSearchFilter(
                    userId,
                    normalizedSearchTerm
                ),
            ];
        }

        const [requests, totalRequests] = await Promise.all([
            FamilyTreeAccessRequest.find(filter)
                .select(
                    [
                        "_id",
                        "treeOwnerId",
                        "familyMemberId",
                        "requesterId",
                        "createdBy",
                        "type",
                        "status",
                        "decidedBy",
                        "decidedAt",
                        "createdAt",
                        "updatedAt",
                    ].join(" "),
                )
                .sort({
                    createdAt: -1,
                    _id: -1,
                })
                .skip(skip)
                .limit(limit)
                .lean(),

            FamilyTreeAccessRequest.countDocuments(filter),
        ]);

        const data = await this.formatJoinRequests(userId.toString(), requests);
        const totalPages = Math.ceil(totalRequests / limit);

        return {
            data,
            pagination: {
                currentPage: page,
                totalPages,
                totalRequests,
                limit,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        };
    }

    static async getPendingRequests(
        actorId: string,
        searchTerm = ""
    ) {
        const userId = objectId(actorId, "authenticated user ID");
        const actor = await User.exists({ _id: userId, isActive: true, isOtpVerified: true });
        const normalizedSearchTerm =
            this.normalizeSearchTerm(searchTerm);

        if (!actor) {
            throw new Error("Verified active account required");
        }

        const requests = await FamilyTreeAccessRequest.find({
            type: "JOIN_REQUEST",
            status: "PENDING",
            $or: [
                { treeOwnerId: userId },
                { requesterId: userId },
            ],
        })
            .select(
                [
                    "_id",
                    "treeOwnerId",
                    "familyMemberId",
                    "requesterId",
                    "createdBy",
                    "type",
                    "status",
                    "decidedBy",
                    "decidedAt",
                    "createdAt",
                    "updatedAt",
                ].join(" "),
            )
            .sort({
                createdAt: -1,
                _id: -1,
            })
            .lean();

        const data = await this.formatJoinRequests(
            userId.toString(),
            requests
        );

        return this.filterVisibleAccessRequests(
            data,
            normalizedSearchTerm
        );
    }

    static async decideJoinRequest(ownerId: string, requestId: string, decision: "APPROVED" | "REJECTED", confirmedFamilyMemberId?: string) {
        if (decision !== "APPROVED" && decision !== "REJECTED") {
            throw new Error("Invalid decision");
        }

        const ownerObjectId = objectId(ownerId, "authenticated user ID");
        const requestObjectId = objectId(requestId, "request ID");

        const session = await mongoose.startSession();

        try {
            session.startTransaction();

            const request = await FamilyTreeAccessRequest.findOne({
                _id: requestObjectId,
                treeOwnerId: ownerObjectId,
                type: "JOIN_REQUEST",
                status: "PENDING",
            }).session(session);

            if (!request || !request.requesterId) {
                throw new Error("Pending join request not found");
            }

            let resolvedMemberId = request.familyMemberId ?? null;

            if (decision === "APPROVED") {
                if (resolvedMemberId && confirmedFamilyMemberId && resolvedMemberId.toString() !== confirmedFamilyMemberId) {
                    throw new Error("Cannot change the member on an existing join request");
                }

                if (!resolvedMemberId) {
                    if (!confirmedFamilyMemberId) {
                        throw new Error("A confirmed familyMemberId is required for approval");
                    }

                    resolvedMemberId = objectId(confirmedFamilyMemberId, "family member ID");
                }

                if (request.requesterId.equals(request.treeOwnerId)) {
                    throw new Error("Cannot approve the tree owner as a joining member");
                }

                const member = await FamilyMember.findOne({
                    _id: resolvedMemberId,
                    ownerId: request.treeOwnerId,
                    isDeleted: false,
                    linkedUserId: null,
                })
                    .select("_id")
                    .session(session);

                if (!member) {
                    throw new Error("Family member not found or already linked");
                }

                // Reuse the existing transactional member-claim logic.
                await this.claimMember(request.requesterId.toString(), resolvedMemberId, request.treeOwnerId, session);

                // Persist the confirmed member for discovery requests.
                request.familyMemberId = resolvedMemberId;
            }

            request.status = decision;
            request.decidedBy = ownerObjectId;
            request.decidedAt = new Date();

            await request.save({ session });
            await this.emitAccessEvent(request._id.toString(), decision === "APPROVED" ? DOMAIN_EVENTS.FAMILY_TREE_JOIN_APPROVED : DOMAIN_EVENTS.FAMILY_TREE_JOIN_REJECTED, session);
            await session.commitTransaction();
            if (decision === "APPROVED") await this.invalidateTreeCaches(request.treeOwnerId.toString(), request.requesterId.toString());

            return {
                requestId: request._id.toString(),
                status: request.status,
                familyMemberId: request.familyMemberId?.toString() ?? null,
                accessEnabled: decision === "APPROVED",
            };
        } catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }

            throw error;
        } finally {
            await session.endSession();
        }
    }

    private static async claimMember(requesterId: string, familyMemberId: Types.ObjectId, treeOwnerId: Types.ObjectId, session: ClientSession): Promise<void> {
        const userId = objectId(requesterId, "requester ID");
        const requester = await User.findOne({ _id: userId, isActive: true, isOtpVerified: true })
            .select("_id")
            .session(session);

        if (!requester) {
            throw new Error("Verified active account required");
        }

        const alreadyLinked = await FamilyMember.exists({ linkedUserId: userId }).session(session);
        if (alreadyLinked) {
            throw new Error("Your account is already linked to a family member");
        }


        const alreadyOwnsTree = await FamilyMember.exists({ ownerId: userId, isDeleted: false }).session(session);
        if (alreadyOwnsTree) {
            throw new Error("Your account already owns a family tree");
        }

        const result = await FamilyMember.updateOne(
            {
                _id: familyMemberId,
                ownerId: treeOwnerId,
                isDeleted: false,
                linkedUserId: null,
            },
            {
                $set: {
                    linkedUserId: userId,
                    updatedBy: userId,
                },
            },
            { session },
        );

        if (result.modifiedCount !== 1) {
            throw new Error("Family member has already been claimed or is unavailable");
        }
    }

    static async acceptInvitation(actorId: string, input: string | { invitationToken?: string; requestId?: string; }) {
        // Preserve compatibility with existing service callers.
        const payload = typeof input === "string" ? { invitationToken: input } : input;
        const invitationToken = payload?.invitationToken;
        const requestId = payload?.requestId;
        const hasToken = invitationToken !== undefined;
        const hasRequestId = requestId !== undefined;

        if (hasToken === hasRequestId) {
            throw new Error("Provide either invitationToken or requestId");
        }

        if (hasToken && (typeof invitationToken !== "string" || !/^[a-f0-9]{64}$/.test(invitationToken))) {
            throw new Error("Invalid invitation token");
        }

        if (hasRequestId && (typeof requestId !== "string" || !/^[a-fA-F0-9]{24}$/.test(requestId))) {
            throw new Error("Invalid invitation request ID");
        }

        const userId = objectId(actorId, "authenticated user ID");
        const session = await mongoose.startSession();

        try {
            session.startTransaction();

            const user = await User.findOne({
                _id: userId,
                isActive: true,
                isOtpVerified: true,
            })
                .select(
                    "_id email isEmailVerified phoneNumber verifiedEmail verifiedPhoneNumber",
                )
                .session(session);

            if (!user) {
                throw new Error("Verified active account required");
            }

            const contacts = this.getVerifiedInvitationContacts(user);
            const recipientConditions = this.invitationContactConditions(contacts);

            if (recipientConditions.length === 0) {
                throw new Error("Verified email or phone number required");
            }

            const invitationIdentifier = typeof invitationToken === "string"
                ? { invitationTokenHash: hashToken(invitationToken) }
                : { _id: objectId(requestId!, "invitation request ID") };

            const request = await FamilyTreeAccessRequest.findOne({
                ...invitationIdentifier,
                type: "INVITATION",
                status: "PENDING",
                invitationExpiresAt: { $gt: new Date() },
                treeOwnerId: { $ne: userId },
                $or: recipientConditions,
            }).session(session);

            if (!request) {
                throw new Error("Invitation invalid, expired or unavailable");
            }

            const familyMemberId = request.familyMemberId;

            if (!familyMemberId) {
                throw new Error("Invitation has no family member");
            }

            // Reuse existing account-linking logic.
            await this.claimMember(actorId, familyMemberId, request.treeOwnerId, session);

            const result = await FamilyTreeAccessRequest.updateOne(
                {
                    _id: request._id,
                    type: "INVITATION",
                    status: "PENDING",
                    invitationExpiresAt: { $gt: new Date() },
                },
                {
                    $set: {
                        status: "APPROVED",
                        requesterId: userId,
                        decidedBy: userId,
                        decidedAt: new Date(),
                        invitationTokenHash: null,
                    },
                },
                { session },
            );

            if (result.modifiedCount !== 1) {
                throw new Error("Invitation already processed or expired");
            }

            await this.emitAccessEvent(request._id.toString(), DOMAIN_EVENTS.FAMILY_TREE_INVITATION_ACCEPTED, session);
            await session.commitTransaction();
            await this.invalidateTreeCaches(request.treeOwnerId.toString(), actorId);

            return {
                success: true,
                requestId: request._id.toString(),
                familyMemberId: familyMemberId.toString(),
                linkedUserId: actorId,
                accessEnabled: true,
            };
        } catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }

            throw error;
        } finally {
            await session.endSession();
        }
    }

    static async rejectInvitation(actorId: string, requestId: string) {
        const userId = objectId(actorId, "authenticated user ID");
        const invitationId = objectId(requestId, "invitation request ID");

        const user = await User.findOne({
            _id: userId,
            isActive: true,
            isOtpVerified: true,
        })
            .select(
                "_id email isEmailVerified phoneNumber verifiedEmail verifiedPhoneNumber",
            )
            .lean();

        if (!user) {
            throw new Error("Verified active account required");
        }

        const contacts = this.getVerifiedInvitationContacts(user);

        const recipientConditions = this.invitationContactConditions(contacts);

        if (recipientConditions.length === 0) {
            throw new Error("Verified email or phone number required");
        }

        const session = await mongoose.startSession();
        try {
            return await session.withTransaction(async () => {
                const invitation = await FamilyTreeAccessRequest.findOneAndUpdate(
                    {
                        _id: invitationId,
                        type: "INVITATION",
                        status: "PENDING",

                        invitationExpiresAt: { $gt: new Date() },

                        treeOwnerId: { $ne: userId },

                        $or: recipientConditions,
                    },
                    {
                        $set: {
                            status: "REJECTED",
                            requesterId: userId,
                            decidedBy: userId,
                            decidedAt: new Date(),
                            invitationTokenHash: null,
                        },
                    },
                    {
                        new: true,
                        runValidators: true,
                        session,
                    },
                )
                    .select("_id familyMemberId status decidedAt")
                    .lean();

                if (!invitation) {
                    throw new Error("Invitation invalid, expired or already processed");
                }

                await this.emitAccessEvent(invitation._id.toString(), DOMAIN_EVENTS.FAMILY_TREE_INVITATION_REJECTED, session);
                return {
                    requestId: invitation._id.toString(),
                    familyMemberId: invitation.familyMemberId?.toString() ?? null,
                    status: invitation.status,
                    decidedAt: invitation.decidedAt,
                    accessEnabled: false,
                };
            });
        } finally {
            await session.endSession();
        }
    }

    static async activateApprovedJoinRequest(actorId: string, requestId: string) {
        const session = await mongoose.startSession();

        try {
            session.startTransaction();

            const request = await FamilyTreeAccessRequest.findOne({
                _id: objectId(requestId, "request ID"),
                requesterId: objectId(actorId, "authenticated user ID"),
                type: "JOIN_REQUEST",
                status: "APPROVED",
            }).session(session);

            if (!request) {
                throw new Error("Approved join request not found");
            }

            const familyMemberId = request.familyMemberId;

            if (!familyMemberId) {
                throw new Error("Approved join request has no linked family member");
            }

            const member = await FamilyMember.findOne({
                _id: familyMemberId,
                ownerId: request.treeOwnerId,
                linkedUserId: objectId(actorId, "authenticated user ID"),
                isDeleted: false,
            })
                .select("_id")
                .session(session);

            if (!member) {
                throw new Error("Approved request has not been linked to your account");
            }

            await session.commitTransaction();

            return {
                success: true,
                familyMemberId: member._id.toString(),
                linkedUserId: actorId,
                accessEnabled: true,
            };
        } catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }
            throw error;
        } finally {
            await session.endSession();
        }
    }

    static async validateInvitation(invitationToken: string) {
        if (!/^[a-f0-9]{64}$/.test(invitationToken)) {
            throw new Error("Invalid invitation token");
        }

        const request = await FamilyTreeAccessRequest.findOne({
            invitationTokenHash: hashToken(invitationToken),
            type: "INVITATION",
            status: "PENDING",
            invitationExpiresAt: { $gt: new Date() },
        }).select("+invitationTokenHash");

        if (!request) {
            throw new Error("Invitation invalid or expired");
        }


        const familyMemberId = request.familyMemberId;

        if (!familyMemberId) {
            throw new Error("Invitation has no family member");
        }

        await this.requireMember(request.treeOwnerId.toString(), familyMemberId.toString());
        // Do not return the token hash or private member data.
        return {
            requestId: request._id.toString(),
            valid: true,
        };
    }

    static async requestToJoinDiscoveredTree(requesterId: string, discoveryToken: string) {
        const requesterObjectId = objectId(requesterId, "requester ID");

        if (!/^[a-f0-9]{64}$/.test(discoveryToken)) {
            throw new Error("Invalid discovery token");
        }

        const session = await mongoose.startSession();

        try {
            session.startTransaction();

            const requester = await User.findOne({
                _id: requesterObjectId,
                isActive: true,
                isOtpVerified: true,
            })
                .select("_id")
                .session(session);

            if (!requester) {
                throw new Error("Verified active account required");
            }

            const existingMember = await FamilyMember.exists({
                $or: [
                    {
                        ownerId: requesterObjectId,
                        isDeleted: false,
                    },
                    {
                        linkedUserId: requesterObjectId,
                        isDeleted: false,
                    },
                ],
            }).session(session);

            if (existingMember) {
                throw new Error("You already belong to a family tree");
            }

            // Atomically consume the token inside the transaction.
            const discovery = await FamilyTreeDiscoveryToken.findOneAndDelete(
                {
                    tokenHash: hashToken(discoveryToken),
                    requesterId: requesterObjectId,
                    expiresAt: { $gt: new Date() },
                },
                { session },
            );

            if (!discovery) {
                throw new Error("Discovery token is invalid or expired");
            }

            if (discovery.treeOwnerId.equals(requesterObjectId)) {
                throw new Error("Cannot join your own family tree");
            }

            const existingRequest = await FamilyTreeAccessRequest.exists({
                treeOwnerId: discovery.treeOwnerId,
                requesterId: requesterObjectId,
                type: "JOIN_REQUEST",
                status: "PENDING",
            }).session(session);

            if (existingRequest) {
                throw new Error("Join request already pending");
            }

            const [request] =
                await FamilyTreeAccessRequest.create(
                    [
                        {
                            treeOwnerId: discovery.treeOwnerId,
                            familyMemberId: null,
                            requesterId: requesterObjectId,
                            type: "JOIN_REQUEST",
                            status: "PENDING",
                            createdBy: requesterObjectId,
                        },
                    ],
                    { session },
                );

            if (!request) {
                throw new Error("Failed to create join request");
            }

            await this.emitAccessEvent(request._id.toString(), DOMAIN_EVENTS.FAMILY_TREE_JOIN_REQUESTED, session);
            await session.commitTransaction();

            return {
                requestId: request._id.toString(),
                status: request.status,
            };
        } catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }

            throw error;
        } finally {
            await session.endSession();
        }
    }

    static async getInvitationHistory(
        actorId: string,
        query: InvitationHistoryQuery = {},
    ) {
        const userId = objectId(actorId, "authenticated user ID");
        const direction = query.direction ?? "ALL";
        const status = query.status ?? "ALL";
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const normalizedSearchTerm =
            this.normalizeSearchTerm(query.searchTerm);

        if (!["ALL", "INCOMING", "OUTGOING"].includes(direction)) {
            throw new Error("Invalid invitation direction");
        }

        if (!["ALL", "PENDING", "APPROVED", "REJECTED", "EXPIRED"].includes(status)) {
            throw new Error("Invalid invitation status");
        }

        if (!Number.isSafeInteger(page) || page < 1) {
            throw new Error("Invalid page number");
        }

        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
            throw new Error("Invalid limit");
        }

        const user = await User.findOne({
            _id: userId,
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id email isEmailVerified phoneNumber verifiedEmail verifiedPhoneNumber")
            .lean();

        if (!user) {
            throw new Error("Verified active account required");
        }

        const contacts = this.getVerifiedInvitationContacts(user);
        const now = new Date();
        const contactConditions = this.invitationContactConditions(contacts);

        // Processed invitations belong to the actual recipient account, not future contact holders.
        const incomingConditions: QueryFilter<IFamilyTreeAccessRequest>[] = [
            {
                requesterId: userId,
                status: { $in: ["APPROVED", "REJECTED"] },
            },
        ];

        // Pending and expired invitations are discovered using the user's currently verified contacts.
        if (contactConditions.length > 0) {
            incomingConditions.push({
                requesterId: null,
                status: "PENDING",
                $or: contactConditions,
            });
        }

        const incomingFilter = {
            treeOwnerId: { $ne: userId },
            $or: incomingConditions,
        };

        const outgoingFilter = { treeOwnerId: userId };

        const directionFilter =
            direction === "INCOMING" ? incomingFilter : direction === "OUTGOING"
                ? outgoingFilter : {
                    $or: [
                        outgoingFilter,
                        incomingFilter,
                    ],
                };

        const statusFilter = status === "EXPIRED"
            ? {
                status: "PENDING",
                invitationExpiresAt: { $lte: now },
            }
            : status === "PENDING"
                ? {
                    status: "PENDING",
                    invitationExpiresAt: { $gt: now },
                }
                : status === "ALL" ? {} : { status };

        const filter:
            QueryFilter<IFamilyTreeAccessRequest> = {
            type: "INVITATION",
            ...directionFilter,
            ...statusFilter,
        };

        if (normalizedSearchTerm) {
            filter.$and = [
                this.buildInvitationSearchFilter(
                    userId,
                    normalizedSearchTerm,
                    contacts,
                    now
                ),
            ];
        }
        const skip = (page - 1) * limit;

        if (!Number.isSafeInteger(skip)) {
            throw new Error("Invalid pagination");
        }

        const [invitations, totalInvitations, existingTree, existingLink] = await Promise.all([
            FamilyTreeAccessRequest.find(filter)
                .select(
                    "_id treeOwnerId familyMemberId requesterId createdBy type status invitedEmail invitedPhoneNumber invitationExpiresAt decidedBy decidedAt createdAt updatedAt",
                )
                .sort({ createdAt: -1, _id: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),

            FamilyTreeAccessRequest.countDocuments(filter),
            FamilyMember.exists({ ownerId: userId, isDeleted: false }),
            FamilyMember.exists({ linkedUserId: userId }),
        ]);

        const memberIds = invitations.flatMap((invitation) => invitation.familyMemberId ? [invitation.familyMemberId] : []);

        const members = await FamilyMember.find({ _id: { $in: memberIds }, isDeleted: false })
            .select("_id ownerId fullName relation linkedUserId")
            .lean();

        const memberMap = new Map(members.map((member) => [member._id.toString(), member]));
        const userMap = await this.getRequestUserMap([
            userId,
            ...invitations.flatMap((invitation) => [invitation.createdBy, invitation.treeOwnerId, invitation.requesterId]),
        ]);

        const data = invitations.map((invitation) => {
            const isOutgoing = invitation.treeOwnerId.toString() === userId.toString();
            const isExpired = invitation.status === "PENDING" && Boolean(invitation.invitationExpiresAt && invitation.invitationExpiresAt <= now);
            const effectiveStatus = isExpired ? "EXPIRED" : invitation.status;
            const member = invitation.familyMemberId ? memberMap.get(invitation.familyMemberId.toString()) : undefined;
            const memberBelongsToTree = Boolean(member && member.ownerId.toString() === invitation.treeOwnerId.toString());
            const memberAvailable = Boolean(memberBelongsToTree && member && !member.linkedUserId);
            const emailMatches = Boolean(contacts.email && contacts.email === invitation.invitedEmail);
            const phoneMatches = Boolean(contacts.phoneNumber && contacts.phoneNumber === invitation.invitedPhoneNumber);
            const isPending = effectiveStatus === "PENDING" && Boolean(invitation.invitationExpiresAt && invitation.invitationExpiresAt > now);
            const canDecide = Boolean(!isOutgoing && isPending && ((emailMatches || phoneMatches) && (!invitation.invitedEmail || emailMatches) && (!invitation.invitedPhoneNumber || phoneMatches)));
            const senderId = invitation.createdBy ?? invitation.treeOwnerId;
            const receiverId = invitation.requesterId ?? (!isOutgoing && ((emailMatches || phoneMatches) && (!invitation.invitedEmail || emailMatches) && (!invitation.invitedPhoneNumber || phoneMatches)) ? userId : null);
            const sender = this.formatRequestUser(userMap.get(senderId.toString()));
            const receiver = receiverId ? this.formatRequestUser(userMap.get(receiverId.toString())) : null;

            return {
                _id: invitation._id,
                requestId: invitation._id.toString(),
                treeOwnerId: invitation.treeOwnerId,
                createdBy: senderId,
                familyMemberId: invitation.familyMemberId ?? null,
                requesterId: invitation.requesterId ?? null,
                type: invitation.type,
                status: effectiveStatus,
                direction: isOutgoing ? "OUTGOING" : "INCOMING",
                sender,
                receiver,
                familyMember: memberBelongsToTree &&
                    member &&
                    (isOutgoing || memberAvailable ||
                        (
                            invitation.status === "APPROVED" &&
                            member.linkedUserId?.toString() ===
                            userId.toString()
                        )
                    )
                    ? {
                        _id: member._id,
                        fullName: member.fullName,
                        relation: member.relation,
                    }
                    : null,

                invitedEmail: isOutgoing || emailMatches ? invitation.invitedEmail ?? null : null,
                invitedPhoneNumber: isOutgoing || phoneMatches ? invitation.invitedPhoneNumber ?? null : null,
                canAccept: Boolean(canDecide && memberAvailable && !existingTree && !existingLink),
                canApprove: false,
                canReject: canDecide,
                expiresAt: invitation.invitationExpiresAt,
                decidedBy: invitation.decidedBy ?? null,
                decidedAt: invitation.decidedAt ?? null,
                createdAt: invitation.createdAt,
                updatedAt: invitation.updatedAt,
            };
        });

        const totalPages = Math.ceil(totalInvitations / limit);

        return {
            data,
            pagination: {
                currentPage: page,
                totalPages,
                totalInvitations,
                limit,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        };
    }
}
