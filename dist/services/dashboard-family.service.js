import { FamilyMember } from "../models/family-member.model.js";
import { FamilyTreeAccessRequest } from "../models/family-tree-access-request.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { AuthorizationService } from "./authorization.service.js";
import { MemberLifeStatus } from "../types/enums.js";
const AGGREGATION_TIMEOUT = 15000;
const TIMEZONE = "Asia/Kolkata";
async function loadSection(name, allowed, loader) {
    if (!allowed) {
        return {
            status: "forbidden",
            data: null,
        };
    }
    try {
        return {
            status: "success",
            data: await loader(),
        };
    }
    catch (error) {
        console.error(`[Dashboard Family] ${name} failed:`, error);
        return {
            status: "error",
            data: null,
        };
    }
}
function distribution(statuses, rows) {
    const counts = new Map(rows.map((row) => [row._id, row.count]));
    const result = statuses.map((status) => ({
        status,
        count: counts.get(status) ?? 0,
    }));
    const unknown = rows
        .filter((row) => !statuses.includes(row._id))
        .reduce((total, row) => total + row.count, 0);
    if (unknown > 0) {
        result.push({
            status: "UNKNOWN",
            count: unknown,
        });
    }
    return result;
}
function getGrowthMonths(now) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: TIMEZONE,
        year: "numeric",
        month: "numeric",
    }).formatToParts(now);
    const year = Number(parts.find((part) => part.type === "year")?.value);
    const month = Number(parts.find((part) => part.type === "month")?.value);
    return Array.from({ length: 6 }, (_, index) => {
        const date = new Date(Date.UTC(year, month - 6 + index, 1));
        return date.toISOString().slice(0, 7);
    });
}
function completeGrowth(months, rows) {
    const counts = new Map(rows.map((row) => [row._id, row.count]));
    return months.map((month) => ({
        month,
        count: counts.get(month) ?? 0,
    }));
}
export class DashboardFamilyService {
    static async getAnalytics(adminId) {
        const access = await AuthorizationService.resolve(adminId);
        if (!access) {
            return null;
        }
        const [canReadTrees, canReadResearch, canReadFinance, canReadRefunds] = await Promise.all([
            AuthorizationService.allows(access, "family_tree.read_any"),
            AuthorizationService.allows(access, "family_research.read"),
            AuthorizationService.allows(access, "finance.overview_read"),
            AuthorizationService.allows(access, "finance.refund_read"),
        ]);
        if (!canReadTrees && !canReadResearch) {
            return null;
        }
        const now = new Date();
        const [trees, accessRequests, research, researchFinance] = await Promise.all([
            loadSection("trees", canReadTrees, () => this.getTreeAnalytics(now)),
            loadSection("accessRequests", canReadTrees, () => this.getAccessAnalytics(now)),
            loadSection("research", canReadResearch, () => this.getResearchAnalytics(now)),
            loadSection("researchFinance", canReadResearch && canReadFinance && canReadRefunds, () => this.getResearchFinance()),
        ]);
        return {
            generatedAt: now.toISOString(),
            trees,
            accessRequests,
            research,
            researchFinance,
        };
    }
    static async getTreeAnalytics(now) {
        const months = getGrowthMonths(now);
        const growthStart = new Date(`${months[0]}-01T00:00:00+05:30`);
        const rows = await FamilyMember.aggregate([
            {
                $match: {
                    isDeleted: false,
                },
            },
            {
                $facet: {
                    summary: [
                        {
                            $group: {
                                _id: null,
                                totalMembers: {
                                    $sum: 1,
                                },
                                livingMembers: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: ["$lifeStatus", MemberLifeStatus.ALIVE],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                deceasedMembers: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: ["$lifeStatus", MemberLifeStatus.DECEASED],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                            },
                        },
                    ],
                    treeCount: [
                        {
                            $match: {
                                ownerId: {
                                    $type: "objectId",
                                },
                            },
                        },
                        {
                            $group: {
                                _id: "$ownerId",
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                    linkedUsers: [
                        {
                            $match: {
                                linkedUserId: {
                                    $type: "objectId",
                                },
                            },
                        },
                        {
                            $group: {
                                _id: "$linkedUserId",
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                    sharedTrees: [
                        {
                            $match: {
                                ownerId: {
                                    $type: "objectId",
                                },
                                linkedUserId: {
                                    $type: "objectId",
                                },
                                $expr: {
                                    $ne: ["$linkedUserId", "$ownerId"],
                                },
                            },
                        },
                        {
                            $group: {
                                _id: "$ownerId",
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                    lifeStatuses: [
                        {
                            $group: {
                                _id: "$lifeStatus",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    memberGrowth: [
                        {
                            $match: {
                                createdAt: {
                                    $gte: growthStart,
                                    $lte: now,
                                },
                            },
                        },
                        {
                            $group: {
                                _id: {
                                    $dateToString: {
                                        format: "%Y-%m",
                                        date: "$createdAt",
                                        timezone: TIMEZONE,
                                    },
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    treeGrowth: [
                        {
                            $match: {
                                ownerId: {
                                    $type: "objectId",
                                },
                            },
                        },
                        {
                            $group: {
                                _id: "$ownerId",
                                firstMemberCreatedAt: {
                                    $min: "$createdAt",
                                },
                            },
                        },
                        {
                            $match: {
                                firstMemberCreatedAt: {
                                    $gte: growthStart,
                                    $lte: now,
                                },
                            },
                        },
                        {
                            $group: {
                                _id: {
                                    $dateToString: {
                                        format: "%Y-%m",
                                        date: "$firstMemberCreatedAt",
                                        timezone: TIMEZONE,
                                    },
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        const result = rows[0];
        const summary = result?.summary?.[0] ?? {
            totalMembers: 0,
            livingMembers: 0,
            deceasedMembers: 0,
        };
        const totalTrees = result?.treeCount?.[0]?.count ?? 0;
        return {
            summary: {
                totalTrees,
                totalMembers: summary.totalMembers,
                livingMembers: summary.livingMembers,
                deceasedMembers: summary.deceasedMembers,
                linkedUsers: result?.linkedUsers?.[0]?.count ?? 0,
                sharedTrees: result?.sharedTrees?.[0]?.count ?? 0,
                averageMembersPerTree: totalTrees > 0 ? Number((summary.totalMembers / totalTrees).toFixed(2)) : null,
            },
            lifeStatuses: distribution(Object.values(MemberLifeStatus), result?.lifeStatuses ?? []),
            memberGrowth: completeGrowth(months, result?.memberGrowth ?? []),
            treeGrowth: completeGrowth(months, result?.treeGrowth ?? []),
        };
    }
    static async getAccessAnalytics(now) {
        const rows = await FamilyTreeAccessRequest.aggregate([
            {
                $project: {
                    type: 1,
                    effectiveStatus: {
                        $cond: [
                            {
                                $and: [
                                    {
                                        $eq: ["$type", "INVITATION"],
                                    },
                                    {
                                        $eq: ["$status", "PENDING"],
                                    },
                                    {
                                        $eq: [
                                            {
                                                $type: "$invitationExpiresAt",
                                            },
                                            "date",
                                        ],
                                    },
                                    {
                                        $lte: ["$invitationExpiresAt", now],
                                    },
                                ],
                            },
                            "EXPIRED",
                            "$status",
                        ],
                    },
                },
            },
            {
                $group: {
                    _id: {
                        type: "$type",
                        status: "$effectiveStatus",
                    },
                    count: {
                        $sum: 1,
                    },
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        const getCount = (type, status) => rows.find((row) => row._id.type === type && row._id.status === status)?.count ?? 0;
        return {
            invitations: {
                pending: getCount("INVITATION", "PENDING"),
                approved: getCount("INVITATION", "APPROVED"),
                rejected: getCount("INVITATION", "REJECTED"),
                expired: getCount("INVITATION", "EXPIRED"),
            },
            joinRequests: {
                pending: getCount("JOIN_REQUEST", "PENDING"),
                approved: getCount("JOIN_REQUEST", "APPROVED"),
                rejected: getCount("JOIN_REQUEST", "REJECTED"),
            },
        };
    }
    static async getResearchAnalytics(now) {
        const months = getGrowthMonths(now);
        const growthStart = new Date(`${months[0]}-01T00:00:00+05:30`);
        const rows = await FamilyResearchRequest.aggregate([
            {
                $facet: {
                    statuses: [
                        {
                            $group: {
                                _id: "$status",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    growth: [
                        {
                            $match: {
                                createdAt: {
                                    $gte: growthStart,
                                    $lte: now,
                                },
                            },
                        },
                        {
                            $group: {
                                _id: {
                                    $dateToString: {
                                        format: "%Y-%m",
                                        date: "$createdAt",
                                        timezone: TIMEZONE,
                                    },
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    completionDuration: [
                        {
                            $match: {
                                status: "COMPLETED",
                                "payment.paidAt": {
                                    $type: "date",
                                },
                                completedAt: {
                                    $type: "date",
                                },
                                $expr: {
                                    $gte: ["$completedAt", "$payment.paidAt"],
                                },
                            },
                        },
                        {
                            $group: {
                                _id: null,
                                averageDays: {
                                    $avg: {
                                        $divide: [
                                            {
                                                $subtract: ["$completedAt", "$payment.paidAt"],
                                            },
                                            86400000,
                                        ],
                                    },
                                },
                                sampleCount: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        const result = rows[0];
        const statuses = distribution(["PENDING_PAYMENT", "IN_PROGRESS", "COMPLETED", "CANCELLED"], result?.statuses ?? []);
        const getCount = (status) => statuses.find((item) => item.status === status)?.count ?? 0;
        const total = statuses.reduce((sum, item) => sum + item.count, 0);
        const completed = getCount("COMPLETED");
        const duration = result?.completionDuration?.[0];
        return {
            summary: {
                total,
                pendingPayment: getCount("PENDING_PAYMENT"),
                inProgress: getCount("IN_PROGRESS"),
                completed,
                cancelled: getCount("CANCELLED"),
                completionRate: total > 0 ? Number(((completed / total) * 100).toFixed(2)) : null,
                averageCompletionDays: duration ? Number(duration.averageDays.toFixed(2)) : null,
                completionSampleCount: duration?.sampleCount ?? 0,
            },
            statuses,
            growth: completeGrowth(months, result?.growth ?? []),
        };
    }
    static async getResearchFinance() {
        const rows = await FamilyResearchRequest.aggregate([
            {
                $match: {
                    currency: "INR",
                },
            },
            {
                $group: {
                    _id: null,
                    grossCollected: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        {
                                            $in: [
                                                "$payment.status",
                                                ["PAID", "REFUND_PENDING", "REFUNDED", "REFUND_FAILED"],
                                            ],
                                        },
                                        {
                                            $eq: [
                                                {
                                                    $type: "$payment.paidAt",
                                                },
                                                "date",
                                            ],
                                        },
                                    ],
                                },
                                "$amount",
                                0,
                            ],
                        },
                    },
                    successfulRefunds: {
                        $sum: {
                            $cond: [
                                {
                                    $eq: ["$refund.status", "SUCCESS"],
                                },
                                {
                                    $ifNull: ["$refund.amount", 0],
                                },
                                0,
                            ],
                        },
                    },
                    pendingRefunds: {
                        $sum: {
                            $cond: [
                                {
                                    $eq: ["$refund.status", "PENDING"],
                                },
                                {
                                    $ifNull: ["$refund.amount", 0],
                                },
                                0,
                            ],
                        },
                    },
                    awaitingPayment: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        {
                                            $eq: ["$status", "PENDING_PAYMENT"],
                                        },
                                        {
                                            $in: ["$payment.status", ["PENDING", "FAILED"]],
                                        },
                                    ],
                                },
                                "$amount",
                                0,
                            ],
                        },
                    },
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        const result = rows[0] ?? {
            grossCollected: 0,
            successfulRefunds: 0,
            pendingRefunds: 0,
            awaitingPayment: 0,
        };
        const round = (value) => Number(value.toFixed(2));
        return {
            currency: "INR",
            grossCollected: round(result.grossCollected),
            successfulRefunds: round(result.successfulRefunds),
            pendingRefunds: round(result.pendingRefunds),
            awaitingPayment: round(result.awaitingPayment),
            netCollections: round(result.grossCollected - result.successfulRefunds),
        };
    }
}
//# sourceMappingURL=dashboard-family.service.js.map