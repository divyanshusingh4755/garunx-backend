import { Review } from "../models/review.model.js";
import { UserQuery } from "../models/userQuery.model.js";
import { ReferralReward } from "../models/referralreward.model.js";
import { Coupon } from "../models/coupon.model.js";
import { Booking } from "../models/booking.model.js";
import { AuthorizationService } from "./authorization.service.js";
const QUERY_TIMEOUT = 15000;
const TOP_LIMIT = 10;
const RECENT_LIMIT = 5;
const CAPABILITIES = [
    "review.read_all",
    "user_query.read",
    "referral_reward.read",
    "coupon.read",
    "booking.read",
];
const OPTIONS = {
    maxTimeMS: QUERY_TIMEOUT,
    allowDiskUse: true,
};
function distribution(rows = [], expected) {
    const counts = new Map(rows.map((row) => [String(row._id), row.count]));
    const result = expected.map((status) => ({
        status,
        count: counts.get(status) ?? 0,
    }));
    const unknown = rows
        .filter((row) => !expected.includes(String(row._id)))
        .reduce((total, row) => total + row.count, 0);
    if (unknown > 0) {
        result.push({
            status: "UNKNOWN",
            count: unknown,
        });
    }
    return result;
}
function countOf(rows = [], status) {
    return rows.find((row) => row._id === status)?.count ?? 0;
}
function percentage(numerator, denominator) {
    return denominator > 0 ? Number(((numerator / denominator) * 100).toFixed(2)) : null;
}
function groupBy(field) {
    return [
        {
            $group: {
                _id: `$${field}`,
                count: { $sum: 1 },
            },
        },
    ];
}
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
        console.error(`[Dashboard Engagement] ${name} failed:`, error);
        return {
            status: "error",
            data: null,
        };
    }
}
export class DashboardEngagementService {
    static async getAnalytics(adminId) {
        const access = await AuthorizationService.resolve(adminId);
        if (!access) {
            return null;
        }
        const [canReadReviews, canReadQueries, canReadReferrals, canReadCoupons, canReadBookings] = await Promise.all(CAPABILITIES.map((capability) => AuthorizationService.allows(access, capability)));
        if (!canReadReviews && !canReadQueries && !canReadReferrals && !canReadCoupons) {
            return null;
        }
        const now = new Date();
        const [reviews, queries, referrals, coupons, couponPerformance] = await Promise.all([
            loadSection("reviews", canReadReviews, () => this.getReviewAnalytics()),
            loadSection("queries", canReadQueries, () => this.getQueryAnalytics(now)),
            loadSection("referrals", canReadReferrals, () => this.getReferralAnalytics()),
            loadSection("coupons", canReadCoupons, () => this.getCouponAnalytics(now)),
            loadSection("couponPerformance", canReadCoupons && canReadBookings, () => this.getCouponPerformance()),
        ]);
        return {
            generatedAt: now.toISOString(),
            reviews,
            queries,
            referrals,
            coupons,
            couponPerformance,
        };
    }
    // Review analytics
    static async getReviewAnalytics() {
        const rows = await Review.aggregate([
            {
                $match: {
                    isDeleted: false,
                },
            },
            {
                $facet: {
                    total: [
                        {
                            $count: "count",
                        },
                    ],
                    directions: groupBy("direction"),
                    visibility: groupBy("visibility"),
                    moderation: groupBy("moderationStatus"),
                    customerRatings: [
                        {
                            $match: {
                                direction: "CUSTOMER_TO_COORDINATOR",
                                visibility: "PUBLISHED",
                                rating: {
                                    $type: "number",
                                    $gte: 1,
                                    $lte: 5,
                                },
                            },
                        },
                        {
                            $group: {
                                _id: null,
                                averageRating: {
                                    $avg: "$rating",
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    ratingDistribution: [
                        {
                            $match: {
                                direction: "CUSTOMER_TO_COORDINATOR",
                                visibility: "PUBLISHED",
                                rating: {
                                    $type: "number",
                                    $gte: 1,
                                    $lte: 5,
                                },
                            },
                        },
                        {
                            $group: {
                                _id: {
                                    $round: ["$rating", 0],
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                },
            },
        ]).option(OPTIONS);
        const result = rows[0] ?? {};
        const customerRating = result.customerRatings?.[0];
        const ratingRows = result.ratingDistribution ?? [];
        return {
            summary: {
                totalReviews: result.total?.[0]?.count ?? 0,
                customerReviews: countOf(result.directions, "CUSTOMER_TO_COORDINATOR"),
                coordinatorReviews: countOf(result.directions, "COORDINATOR_TO_CUSTOMER"),
                publishedReviews: countOf(result.visibility, "PUBLISHED"),
                flaggedReviews: countOf(result.moderation, "FLAGGED"),
                averageCustomerRating: customerRating?.count > 0 ? Number(customerRating.averageRating.toFixed(2)) : null,
                ratedCustomerReviews: customerRating?.count ?? 0,
            },
            directions: distribution(result.directions, [
                "CUSTOMER_TO_COORDINATOR",
                "COORDINATOR_TO_CUSTOMER",
            ]),
            visibility: distribution(result.visibility, ["PUBLISHED", "HIDDEN", "UNPUBLISHED"]),
            moderation: distribution(result.moderation, ["CLEAN", "FLAGGED"]),
            ratings: [5, 4, 3, 2, 1].map((rating) => ({
                id: String(rating),
                name: `${rating} Star`,
                count: ratingRows.find((row) => row._id === rating)?.count ?? 0,
            })),
        };
    }
    // Customer support analytics
    static async getQueryAnalytics(now) {
        const activeStatuses = ["PENDING", "ONGOING"];
        const ageingThreshold = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const rows = await UserQuery.aggregate([
            {
                $match: {
                    isDeleted: false,
                },
            },
            {
                $facet: {
                    statuses: groupBy("status"),
                    requesterTypes: groupBy("requesterType"),
                    openPriorities: [
                        {
                            $match: {
                                status: {
                                    $in: activeStatuses,
                                },
                            },
                        },
                        ...groupBy("priority"),
                    ],
                    categories: [
                        ...groupBy("category"),
                        {
                            $sort: {
                                count: -1,
                                _id: 1,
                            },
                        },
                    ],
                    openSummary: [
                        {
                            $match: {
                                status: {
                                    $in: activeStatuses,
                                },
                            },
                        },
                        {
                            $group: {
                                _id: null,
                                openQueries: {
                                    $sum: 1,
                                },
                                highPriority: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $in: ["$priority", ["HIGH", "URGENT"]],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                unassigned: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: [
                                                    {
                                                        $ifNull: ["$assignedAdminId", null],
                                                    },
                                                    null,
                                                ],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                unreadQueries: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $gt: ["$adminUnreadCount", 0],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                openOver24Hours: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $and: [
                                                    {
                                                        $eq: [
                                                            {
                                                                $type: "$createdAt",
                                                            },
                                                            "date",
                                                        ],
                                                    },
                                                    {
                                                        $lt: ["$createdAt", ageingThreshold],
                                                    },
                                                ],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                            },
                        },
                    ],
                    resolution: [
                        {
                            $match: {
                                status: "RESOLVED",
                                createdAt: {
                                    $type: "date",
                                },
                                resolvedAt: {
                                    $type: "date",
                                },
                            },
                        },
                        {
                            $match: {
                                $expr: {
                                    $and: [
                                        {
                                            $gte: ["$resolvedAt", "$createdAt"],
                                        },
                                        {
                                            $lte: ["$resolvedAt", now],
                                        },
                                    ],
                                },
                            },
                        },
                        {
                            $group: {
                                _id: null,
                                averageMilliseconds: {
                                    $avg: {
                                        $subtract: ["$resolvedAt", "$createdAt"],
                                    },
                                },
                                sampleSize: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    recentActive: [
                        {
                            $match: {
                                status: {
                                    $in: activeStatuses,
                                },
                            },
                        },
                        {
                            $sort: {
                                createdAt: -1,
                                _id: -1,
                            },
                        },
                        {
                            $limit: RECENT_LIMIT,
                        },
                        {
                            $project: {
                                queryReference: 1,
                                subject: 1,
                                category: 1,
                                priority: 1,
                                status: 1,
                                requesterType: 1,
                                adminUnreadCount: 1,
                                createdAt: 1,
                            },
                        },
                    ],
                },
            },
        ]).option(OPTIONS);
        const result = rows[0] ?? {};
        const statuses = result.statuses ?? [];
        const total = statuses.reduce((sum, item) => sum + item.count, 0);
        const resolved = countOf(statuses, "RESOLVED");
        const open = result.openSummary?.[0] ?? {};
        const resolution = result.resolution?.[0];
        return {
            summary: {
                totalQueries: total,
                pendingQueries: countOf(statuses, "PENDING"),
                ongoingQueries: countOf(statuses, "ONGOING"),
                resolvedQueries: resolved,
                rejectedQueries: countOf(statuses, "REJECTED"),
                openQueries: open.openQueries ?? 0,
                highPriorityOpen: open.highPriority ?? 0,
                unassignedOpen: open.unassigned ?? 0,
                unreadOpen: open.unreadQueries ?? 0,
                openOver24Hours: open.openOver24Hours ?? 0,
                resolutionRate: percentage(resolved, total),
                averageResolutionHours: resolution?.sampleSize > 0
                    ? Number((resolution.averageMilliseconds / 3600000).toFixed(2))
                    : null,
                resolutionSampleSize: resolution?.sampleSize ?? 0,
            },
            statuses: distribution(statuses, ["PENDING", "ONGOING", "RESOLVED", "REJECTED"]),
            requesterTypes: distribution(result.requesterTypes, ["USER", "COORDINATOR"]),
            openPriorities: distribution(result.openPriorities, ["URGENT", "HIGH", "NORMAL", "LOW"]),
            categories: (result.categories ?? []).map((row) => ({
                id: String(row._id),
                name: String(row._id ?? "UNKNOWN"),
                count: row.count,
            })),
            recentActive: result.recentActive ?? [],
        };
    }
    // Referral reward analytics
    static async getReferralAnalytics() {
        const rows = await ReferralReward.aggregate([
            {
                $facet: {
                    statuses: groupBy("status"),
                    awarded: [
                        {
                            $match: {
                                status: "AWARDED",
                            },
                        },
                        {
                            $group: {
                                _id: null,
                                referrerCouponValue: {
                                    $sum: "$referrerRewardAmount",
                                },
                                referredCouponValue: {
                                    $sum: "$referredRewardAmount",
                                },
                            },
                        },
                    ],
                    distinctReferrers: [
                        {
                            $group: {
                                _id: "$referrerUserId",
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                    distinctReferredUsers: [
                        {
                            $group: {
                                _id: "$referredUserId",
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                },
            },
        ]).option(OPTIONS);
        const result = rows[0] ?? {};
        const statuses = result.statuses ?? [];
        const total = statuses.reduce((sum, row) => sum + row.count, 0);
        const awarded = countOf(statuses, "AWARDED");
        const amounts = result.awarded?.[0] ?? {};
        const referrerCouponValue = amounts.referrerCouponValue ?? 0;
        const referredCouponValue = amounts.referredCouponValue ?? 0;
        return {
            summary: {
                totalRewardRecords: total,
                pendingRewards: countOf(statuses, "PENDING"),
                awardedRewards: awarded,
                failedRewards: countOf(statuses, "FAILED"),
                distinctReferrers: result.distinctReferrers?.[0]?.count ?? 0,
                distinctReferredUsers: result.distinctReferredUsers?.[0]?.count ?? 0,
                awardRate: percentage(awarded, total),
                referrerCouponValue,
                referredCouponValue,
                totalAwardedCouponValue: referrerCouponValue + referredCouponValue,
            },
            statuses: distribution(statuses, ["PENDING", "AWARDED", "FAILED"]),
        };
    }
    // Coupon configuration analytics
    static async getCouponAnalytics(now) {
        const rows = await Coupon.aggregate([
            {
                $addFields: {
                    dashboardStatus: {
                        $switch: {
                            branches: [
                                {
                                    case: {
                                        $ne: ["$isActive", true],
                                    },
                                    then: "INACTIVE",
                                },
                                {
                                    case: {
                                        $and: [
                                            {
                                                $eq: [
                                                    {
                                                        $type: "$validTill",
                                                    },
                                                    "date",
                                                ],
                                            },
                                            {
                                                $lt: ["$validTill", now],
                                            },
                                        ],
                                    },
                                    then: "EXPIRED",
                                },
                                {
                                    case: {
                                        $and: [
                                            {
                                                $eq: [
                                                    {
                                                        $type: "$validFrom",
                                                    },
                                                    "date",
                                                ],
                                            },
                                            {
                                                $gt: ["$validFrom", now],
                                            },
                                        ],
                                    },
                                    then: "UPCOMING",
                                },
                                {
                                    case: {
                                        $and: [
                                            {
                                                $gt: ["$usageLimit", 0],
                                            },
                                            {
                                                $gte: ["$usedCount", "$usageLimit"],
                                            },
                                        ],
                                    },
                                    then: "EXHAUSTED",
                                },
                            ],
                            default: "AVAILABLE",
                        },
                    },
                },
            },
            {
                $facet: {
                    statuses: groupBy("dashboardStatus"),
                    applicability: groupBy("applicableOn"),
                    discountTypes: groupBy("discountType"),
                    summary: [
                        {
                            $group: {
                                _id: null,
                                totalCoupons: {
                                    $sum: 1,
                                },
                                administrativelyActive: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: ["$isActive", true],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                recordedUsageCount: {
                                    $sum: "$usedCount",
                                },
                                userSpecificCoupons: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $ne: [
                                                    {
                                                        $ifNull: ["$assignedUserId", null],
                                                    },
                                                    null,
                                                ],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                            },
                        },
                    ],
                    mostUsed: [
                        {
                            $match: {
                                usedCount: {
                                    $gt: 0,
                                },
                            },
                        },
                        {
                            $sort: {
                                usedCount: -1,
                                _id: 1,
                            },
                        },
                        {
                            $limit: TOP_LIMIT,
                        },
                        {
                            $project: {
                                _id: 0,
                                id: "$_id",
                                name: {
                                    $ifNull: ["$name", "Unnamed coupon"],
                                },
                                count: "$usedCount",
                            },
                        },
                    ],
                },
            },
        ]).option(OPTIONS);
        const result = rows[0] ?? {};
        const summary = result.summary?.[0] ?? {};
        return {
            summary: {
                totalCoupons: summary.totalCoupons ?? 0,
                administrativelyActive: summary.administrativelyActive ?? 0,
                inactiveCoupons: countOf(result.statuses, "INACTIVE"),
                expiredCoupons: countOf(result.statuses, "EXPIRED"),
                upcomingCoupons: countOf(result.statuses, "UPCOMING"),
                exhaustedCoupons: countOf(result.statuses, "EXHAUSTED"),
                potentiallyAvailable: countOf(result.statuses, "AVAILABLE"),
                recordedUsageCount: summary.recordedUsageCount ?? 0,
                userSpecificCoupons: summary.userSpecificCoupons ?? 0,
            },
            statuses: distribution(result.statuses, [
                "AVAILABLE",
                "INACTIVE",
                "EXPIRED",
                "UPCOMING",
                "EXHAUSTED",
            ]),
            applicability: distribution(result.applicability, ["ALL", "SERVICE", "PACKAGE", "REFERRAL"]),
            discountTypes: distribution(result.discountTypes, ["FIXED", "PERCENTAGE"]),
            mostUsed: result.mostUsed ?? [],
        };
    }
    // Historical booking coupon performance
    static async getCouponPerformance() {
        const rows = await Booking.aggregate([
            {
                $match: {
                    isDeleted: false,
                    status: {
                        $nin: ["CANCELLED", "EXPIRED"],
                    },
                    "payment.status": {
                        $in: ["PAID", "PARTIAL_REFUND"],
                    },
                    "pricing.couponId": {
                        $type: "objectId",
                    },
                },
            },
            {
                $facet: {
                    summary: [
                        {
                            $group: {
                                _id: null,
                                qualifyingBookings: {
                                    $sum: 1,
                                },
                                recordedDiscount: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $and: [
                                                    {
                                                        $isNumber: "$pricing.discountAmount",
                                                    },
                                                    {
                                                        $gte: ["$pricing.discountAmount", 0],
                                                    },
                                                ],
                                            },
                                            "$pricing.discountAmount",
                                            0,
                                        ],
                                    },
                                },
                                validDiscountRecords: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $and: [
                                                    {
                                                        $isNumber: "$pricing.discountAmount",
                                                    },
                                                    {
                                                        $gte: ["$pricing.discountAmount", 0],
                                                    },
                                                ],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                            },
                        },
                    ],
                    ranking: [
                        {
                            $sort: {
                                createdAt: -1,
                                _id: -1,
                            },
                        },
                        {
                            $group: {
                                _id: "$pricing.couponId",
                                name: {
                                    $first: "$pricing.couponCode",
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                        {
                            $sort: {
                                count: -1,
                                _id: 1,
                            },
                        },
                        {
                            $limit: TOP_LIMIT,
                        },
                        {
                            $project: {
                                _id: 0,
                                id: "$_id",
                                name: {
                                    $ifNull: ["$name", "Unknown coupon"],
                                },
                                count: 1,
                            },
                        },
                    ],
                },
            },
        ]).option(OPTIONS);
        const result = rows[0] ?? {};
        const summary = result.summary?.[0] ?? {};
        const qualifyingBookings = summary.qualifyingBookings ?? 0;
        const validDiscountRecords = summary.validDiscountRecords ?? 0;
        const recordedDiscount = summary.recordedDiscount ?? 0;
        return {
            summary: {
                qualifyingBookings,
                recordedDiscount,
                validDiscountRecords,
                missingDiscountRecords: qualifyingBookings - validDiscountRecords,
                averageRecordedDiscount: validDiscountRecords > 0
                    ? Number((recordedDiscount / validDiscountRecords).toFixed(2))
                    : null,
            },
            ranking: result.ranking ?? [],
        };
    }
}
//# sourceMappingURL=dashboard-engagement.service.js.map