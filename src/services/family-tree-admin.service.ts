import { Types, type PipelineStage } from "mongoose";
import { FamilyMember } from "../models/family-member.model.js";
import { User } from "../models/user.model.js";
import { FamilyRelation } from "../types/enums.js";
import { HttpError } from "../utils/httpError.js";

export type AdminFamilyTreeType = "ALL" | "INDIVIDUAL" | "SHARED";

export interface GetAdminFamilyTreesQuery {
    page?: number;
    limit?: number;
    search?: string;
    treeType?: AdminFamilyTreeType;
}

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class FamilyTreeAdminService {
    // GET ALL FAMILY TREES
    static async getAllTrees(query: GetAdminFamilyTreesQuery = {}) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const search = query.search?.trim() ?? "";
        const treeType = query.treeType ?? "ALL";

        if (!Number.isInteger(page) || page < 1 || page > 100000) {
            throw new HttpError(400, "Invalid page number");
        }

        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            throw new HttpError(400, "Invalid page limit");
        }

        if (!["ALL", "INDIVIDUAL", "SHARED"].includes(treeType)) {
            throw new HttpError(400, "Invalid family tree type");
        }

        if (search.length > 120) {
            throw new HttpError(400, "Search cannot exceed 120 characters");
        }

        const skip = (page - 1) * limit;

        const pipeline: PipelineStage[] = [
            // Only trees with at least one active member.
            { $match: { isDeleted: false } },

            // Identify canonical tree owners.
            { $group: { _id: "$ownerId" } },

            // Fetch owner information.
            {
                $lookup: {
                    from: User.collection.name,
                    localField: "_id",
                    foreignField: "_id",
                    as: "owner",
                },
            },
            { $unwind: "$owner" },

            // Match the existing tree access resolver.
            { $match: { "owner.isActive": true } },

            // Retain only required owner information.
            {
                $project: {
                    _id: 1,
                    owner: {
                        _id: 1,
                        fullName: 1,
                        email: 1,
                        phoneNumber: 1,
                        userReference: 1,
                    },
                },
            },
        ];

        // Search by owner information.
        if (search) {
            const regex = new RegExp(escapeRegex(search), "i");
            pipeline.push({
                $match: {
                    $or: [
                        { "owner.fullName": regex },
                        { "owner.email": regex },
                        { "owner.phoneNumber": regex },
                        { "owner.userReference": regex },
                    ],
                },
            });
        }

        pipeline.push(
            // Fetch member statistics using the same membership logic as FamilyTreeService.
            {
                $lookup: {
                    from: FamilyMember.collection.name,
                    let: { treeOwnerId: "$_id" },
                    pipeline: [
                        {
                            $match: {
                                isDeleted: false,
                                $expr: {
                                    $or: [
                                        { $eq: ["$ownerId", "$$treeOwnerId"] },
                                        { $in: ["$$treeOwnerId", { $ifNull: ["$treeOwnerIds", []] }] },
                                    ],
                                },
                            },
                        },

                        {
                            $group: {
                                _id: null,
                                totalMembers: { $sum: 1 },
                                selfMemberIds: {
                                    $addToSet: {
                                        $cond: [
                                            {
                                                $and: [
                                                    { $eq: ["$relation", FamilyRelation.SELF] },
                                                    { $eq: ["$ownerId", "$$treeOwnerId"] },
                                                ],
                                            },
                                            "$_id",
                                            null,
                                        ],
                                    },
                                },

                                linkedUserIds: { $addToSet: { $ifNull: ["$linkedUserId", null] } },
                                createdAt: { $min: "$createdAt" },
                                updatedAt: { $max: "$updatedAt" },
                            },
                        },
                    ],
                    as: "memberStats",
                },
            },
            { $unwind: "$memberStats" },

            // Remove null SELF references.
            {
                $set: {
                    selfMemberIds: { $setDifference: ["$memberStats.selfMemberIds", [null]] },

                    // Include the owner exactly once.
                    registeredUserIds: {
                        $setUnion: [
                            { $setDifference: ["$memberStats.linkedUserIds", [null]] },
                            ["$_id"],
                        ],
                    },
                },
            },

            // Resolve actual registered user accounts.
            {
                $lookup: {
                    from: User.collection.name,
                    localField: "registeredUserIds",
                    foreignField: "_id",
                    as: "registeredUsers",
                },
            },

            {
                $set: {
                    treeOwnerId: "$_id",
                    selfMemberId: {
                        $ifNull: [
                            { $arrayElemAt: ["$selfMemberIds", 0] },
                            null,
                        ],
                    },
                    totalMembers: "$memberStats.totalMembers",
                    linkedUsersCount: { $size: "$registeredUsers" },
                    createdAt: "$memberStats.createdAt",
                    updatedAt: "$memberStats.updatedAt",
                },
            },

            {
                $set: { treeType: { $cond: [{ $gt: ["$linkedUsersCount", 1] }, "SHARED", "INDIVIDUAL"] } },
            },
        );

        // Filter individual or shared trees.
        if (treeType !== "ALL") {
            pipeline.push({
                $match: {
                    treeType,
                },
            });
        }

        pipeline.push(
            // Return only public admin listing fields.
            {
                $project: {
                    _id: 0,
                    treeOwnerId: 1,
                    owner: 1,
                    selfMemberId: 1,
                    totalMembers: 1,
                    linkedUsersCount: 1,
                    treeType: 1,
                    createdAt: 1,
                    updatedAt: 1,
                },
            },

            // Stable ordering for pagination.
            { $sort: { createdAt: -1, treeOwnerId: 1 } },
            {
                $facet: {
                    trees: [{ $skip: skip }, { $limit: limit }],
                    metadata: [{ $count: "totalTrees" }],
                },
            },
        );

        const [result] = await FamilyMember.aggregate(pipeline).allowDiskUse(true).exec();
        const trees = result?.trees ?? [];
        const totalTrees = result?.metadata?.[0]?.totalTrees ?? 0;
        const totalPages = Math.ceil(totalTrees / limit);

        return {
            trees,
            pagination: {
                currentPage: page,
                totalPages,
                totalTrees,
                limit,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
        };
    }

    // GET FAMILY TREE LINKED USERS

    static async getLinkedUsers(ownerId: string) {
        if (!Types.ObjectId.isValid(ownerId)) {
            throw new HttpError(400, "Invalid family tree owner ID");
        }

        const ownerObjectId = new Types.ObjectId(ownerId);

        // Respect existing active-owner access rules.
        const owner = await User.findOne({ _id: ownerObjectId, isActive: true })
            .select("_id fullName email phoneNumber userReference isActive")
            .lean();

        if (!owner) {
            throw new HttpError(404, "Family tree owner not found");
        }

        const existingTree = await FamilyMember.exists({ ownerId: ownerObjectId, isDeleted: false });

        if (!existingTree) {
            throw new HttpError(404, "Family tree not found");
        }

        const [selfMember, linkedMembers] = await Promise.all([
            FamilyMember.findOne({
                ownerId: ownerObjectId,
                relation: FamilyRelation.SELF,
                isDeleted: false,
            })
                .select("_id relation fullName")
                .lean(),

            FamilyMember.find({
                isDeleted: false,
                $or: [
                    { ownerId: ownerObjectId },
                    { treeOwnerIds: ownerObjectId },
                ],
                linkedUserId: { $type: "objectId" },
            })
                .select("_id linkedUserId fullName relation")
                .sort({ createdAt: 1, _id: 1 })
                .lean(),
        ]);

        // Deduplicate registered user IDs.
        const linkedUserIds = [
            ...new Set(
                linkedMembers
                    .map((member) => member.linkedUserId?.toString())
                    .filter((id): id is string => Boolean(id) && id !== ownerId),
            ),
        ];

        // Fetch linked accounts in a single query.
        const linkedUsers = await User.find({ _id: { $in: linkedUserIds.map((id) => new Types.ObjectId(id)) } })
            .select("_id fullName email phoneNumber userReference isActive")
            .lean();

        const memberByUserId = new Map(linkedMembers.map((member) => [member.linkedUserId?.toString(), member]));

        // Original owner always appears first.
        const users = [
            {
                userId: owner._id.toString(),
                memberId: selfMember?._id.toString() ?? null,
                fullName: owner.fullName ?? selfMember?.fullName ?? null,
                email: owner.email ?? null,
                phoneNumber: owner.phoneNumber ?? null,
                userReference: owner.userReference ?? null,
                accessType: "OWNER" as const,
                relation: selfMember?.relation ?? null,
                isActive: owner.isActive,
            },

            ...linkedUsers.map((user) => {
                const member = memberByUserId.get(user._id.toString());
                return {
                    userId: user._id.toString(),
                    memberId: member?._id.toString() ?? null,
                    fullName: user.fullName ?? member?.fullName ?? null,
                    email: user.email ?? null,
                    phoneNumber: user.phoneNumber ?? null,
                    userReference: user.userReference ?? null,
                    accessType: "MEMBER" as const,
                    relation: member?.relation ?? null,
                    isActive: user.isActive,
                };
            }),
        ];

        return {
            treeOwnerId: owner._id.toString(),
            totalUsers: users.length,
            users,
        };
    }
}
