import mongoose, { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { ReferralReward } from "../models/referralreward.model.js";
import { Booking } from "../models/booking.model.js";
import { Coupon } from "../models/coupon.model.js";
import { generateCouponCode } from "../utils/generateCouponCode.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { CACHE_TTL_SECONDS } from "../cache/constants.js";
import { Role } from "../types/rbac.js";
import { OutboxService } from "./outbox.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { escapeCsv } from "../utils/csv.js";
export class ReferralRewardService {
    static async invalidateReferralCache(referrerUserId) {
        await Promise.all([
            RedisCacheService.delete(CacheKeys.referralInfo(referrerUserId)),
            RedisCacheService.delete(CacheKeys.referralStats(referrerUserId)),
            RedisCacheService.deleteByPattern(CacheKeys.referralHistoryPattern(referrerUserId)),
            RedisCacheService.deleteByPattern(CacheKeys.referralRewardListPattern()),
        ]);
    }
    static normalizeSearchTerm(searchTerm) {
        const normalizedSearchTerm = searchTerm?.trim() ?? "";
        if (normalizedSearchTerm.length > 100) {
            throw new Error("Search term cannot exceed 100 characters");
        }
        return normalizedSearchTerm;
    }
    static buildRewardSearchConditions(searchTerm, scope) {
        const regex = new RegExp(escapeRegex(searchTerm), "i");
        const conditions = [
            {
                status: regex,
            },
        ];
        // Exact reward and related identifiers.
        if (/^[a-fA-F0-9]{24}$/.test(searchTerm)) {
            const objectId = new Types.ObjectId(searchTerm);
            conditions.push({
                _id: objectId,
            }, {
                referredUserId: objectId,
            });
            // These fields are not returned by the
            // customer referral history projection.
            if (scope === "ADMIN") {
                conditions.push({
                    referrerUserId: objectId,
                }, {
                    bookingId: objectId,
                }, {
                    referrerCouponId: objectId,
                }, {
                    referredCouponId: objectId,
                });
            }
        }
        // Exact numeric reward amount.
        if (/^\d+(?:\.\d{1,2})?$/.test(searchTerm)) {
            const amount = Number(searchTerm);
            if (Number.isFinite(amount) && amount >= 0) {
                conditions.push({
                    referrerRewardAmount: amount,
                }, {
                    referredRewardAmount: amount,
                });
            }
        }
        return conditions;
    }
    static async buildCustomerSearchConditions(userId, searchTerm) {
        const conditions = this.buildRewardSearchConditions(searchTerm, "CUSTOMER");
        const regex = new RegExp(escapeRegex(searchTerm), "i");
        // Identify referred users already associated
        // with this customer's reward history.
        const referredUserIds = await ReferralReward.distinct("referredUserId", {
            referrerUserId: userId,
        });
        if (referredUserIds.length === 0) {
            return conditions;
        }
        // Search only those related users.
        const matchingUsers = await User.find({
            _id: {
                $in: referredUserIds,
            },
            $or: [
                {
                    fullName: regex,
                },
                {
                    email: regex,
                },
                {
                    phoneNumber: regex,
                },
            ],
        })
            .select("_id")
            .lean();
        if (matchingUsers.length > 0) {
            conditions.push({
                referredUserId: {
                    $in: matchingUsers.map((user) => user._id),
                },
            });
        }
        return conditions;
    }
    static async buildAdminSearchConditions(searchTerm) {
        const conditions = this.buildRewardSearchConditions(searchTerm, "ADMIN");
        const regex = new RegExp(escapeRegex(searchTerm), "i");
        const [matchingUsers, matchingBookings] = await Promise.all([
            User.find({
                $or: [
                    {
                        fullName: regex,
                    },
                    {
                        email: regex,
                    },
                    {
                        phoneNumber: regex,
                    },
                    {
                        userReference: regex,
                    },
                ],
            })
                .select("_id")
                .lean(),
            Booking.find({
                bookingReference: regex,
            })
                .select("_id")
                .lean(),
        ]);
        if (matchingUsers.length > 0) {
            const matchingUserIds = matchingUsers.map((user) => user._id);
            conditions.push({
                referrerUserId: {
                    $in: matchingUserIds,
                },
            }, {
                referredUserId: {
                    $in: matchingUserIds,
                },
            });
        }
        if (matchingBookings.length > 0) {
            conditions.push({
                bookingId: {
                    $in: matchingBookings.map((booking) => booking._id),
                },
            });
        }
        return conditions;
    }
    static ensureValidObjectId(value, fieldName) {
        if (!Types.ObjectId.isValid(value)) {
            throw new Error(`Invalid ${fieldName}`);
        }
    }
    static async processReferralReward(userId, bookingId) {
        this.ensureValidObjectId(userId, "userId");
        this.ensureValidObjectId(bookingId, "bookingId");
        const session = await mongoose.startSession();
        let affectedReferrerUserId = null;
        try {
            await session.withTransaction(async () => {
                affectedReferrerUserId = null;
                const user = await User.findById(userId).session(session);
                if (!user) {
                    throw new Error("User not found");
                }
                if (!user.referredBy) {
                    return;
                }
                if (user.referredBy.toString() === user._id.toString()) {
                    return;
                }
                // The earliest eligible paid booking wins, including recovery after
                // more than one successful checkout. The unique referral reward index
                // and the transaction prevent a double award.
                const qualifyingBooking = await Booking.findOne({
                    userId: user._id,
                    isDeleted: false,
                    "payment.status": "PAID",
                    status: { $nin: ["CANCELLED", "EXPIRED"] },
                })
                    .sort({ "payment.paidAt": 1, _id: 1 })
                    .select("_id")
                    .session(session)
                    .lean();
                if (!qualifyingBooking)
                    return;
                const existingReward = await ReferralReward.findOne({ referredUserId: user._id })
                    .select("_id")
                    .session(session)
                    .lean();
                if (existingReward) {
                    return;
                }
                const referrer = await User.findOne({
                    _id: user.referredBy,
                    role: Role.USER,
                    isActive: true,
                }).session(session);
                if (!referrer) {
                    return;
                }
                const referrerRewardAmount = 200;
                const referredRewardAmount = 100;
                const [referrerCoupon] = await Coupon.create([
                    {
                        name: "Referral Reward",
                        couponCode: generateCouponCode("REF"),
                        assignedUserId: referrer._id,
                        applicableOn: "REFERRAL",
                        services: [],
                        packages: [],
                        discount: referrerRewardAmount,
                        discountType: "FIXED",
                        usageLimit: 1,
                        minOrderAmount: 0,
                        isActive: true,
                    },
                ], { session });
                const [referredCoupon] = await Coupon.create([
                    {
                        name: "Welcome Referral Reward",
                        couponCode: generateCouponCode("WELCOME"),
                        assignedUserId: user._id,
                        applicableOn: "REFERRAL",
                        services: [],
                        packages: [],
                        discount: referredRewardAmount,
                        discountType: "FIXED",
                        usageLimit: 1,
                        minOrderAmount: 0,
                        isActive: true,
                    },
                ], { session });
                if (!referrerCoupon || !referredCoupon) {
                    throw new Error("Failed to create referral coupons");
                }
                const [reward] = await ReferralReward.create([
                    {
                        referrerUserId: referrer._id,
                        referredUserId: user._id,
                        bookingId: qualifyingBooking._id,
                        referrerCouponId: referrerCoupon._id,
                        referredCouponId: referredCoupon._id,
                        referrerRewardAmount,
                        referredRewardAmount,
                        status: "AWARDED",
                    },
                ], { session });
                if (!reward)
                    throw new Error("Failed to create referral reward");
                await OutboxService.createEvent({
                    eventId: `REFERRAL.REWARD_AWARDED:${reward._id.toString()}`,
                    eventType: DOMAIN_EVENTS.REFERRAL_REWARD_AWARDED,
                    aggregateType: "REFERRAL_REWARD",
                    aggregateId: reward._id.toString(),
                    payload: { rewardId: reward._id.toString() },
                    session,
                });
                // Only mark cache invalidation after the reward is actually created.
                affectedReferrerUserId = referrer._id.toString();
            });
            // Mongo transaction has committed here.
            if (affectedReferrerUserId) {
                await Promise.all([
                    this.invalidateReferralCache(affectedReferrerUserId),
                    RedisCacheService.deleteByPattern(CacheKeys.couponListPattern()),
                ]);
            }
        }
        finally {
            await session.endSession();
        }
    }
    static async getReferralInfo(userId) {
        this.ensureValidObjectId(userId, "userId");
        return RedisCacheService.getOrSet({
            key: CacheKeys.referralInfo(userId),
            ttlSeconds: CACHE_TTL_SECONDS.REFERRAL_INFO,
            loader: async () => {
                const user = await User.findById(userId).select("fullName referralCode").lean();
                if (!user) {
                    throw new Error("User not found");
                }
                const userObjectId = new Types.ObjectId(userId);
                const [totalReferrals, successfulReferrals, totalRewards] = await Promise.all([
                    User.countDocuments({ referredBy: userObjectId, role: Role.USER }),
                    ReferralReward.countDocuments({ referrerUserId: userObjectId, status: "AWARDED" }),
                    ReferralReward.aggregate([
                        { $match: { referrerUserId: userObjectId, status: "AWARDED" } },
                        { $group: { _id: null, total: { $sum: "$referrerRewardAmount" } } },
                    ]),
                ]);
                return {
                    referralCode: user.referralCode,
                    totalReferrals,
                    successfulReferrals,
                    totalRewardsEarned: totalRewards[0]?.total ?? 0,
                };
            },
        });
    }
    static async getReferralStats(userId) {
        this.ensureValidObjectId(userId, "userId");
        return RedisCacheService.getOrSet({
            key: CacheKeys.referralStats(userId),
            ttlSeconds: CACHE_TTL_SECONDS.REFERRAL_STATS,
            loader: async () => {
                const stats = await ReferralReward.aggregate([
                    { $match: { referrerUserId: new Types.ObjectId(userId) } },
                    {
                        $group: {
                            _id: "$status",
                            count: { $sum: 1 },
                            totalReward: { $sum: "$referrerRewardAmount" },
                        },
                    },
                ]);
                const result = {
                    pending: { count: 0, reward: 0 },
                    awarded: { count: 0, reward: 0 },
                    failed: { count: 0, reward: 0 },
                };
                for (const item of stats) {
                    const value = { count: item.count, reward: item.totalReward };
                    if (item._id === "PENDING") {
                        result.pending = value;
                    }
                    else if (item._id === "AWARDED") {
                        result.awarded = value;
                    }
                    else if (item._id === "FAILED") {
                        result.failed = value;
                    }
                }
                return result;
            },
        });
    }
    static async getReferralHistory(userId, page = 1, limit = 20, searchTerm = "") {
        this.ensureValidObjectId(userId, "userId");
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
        const normalizedSearchTerm = this.normalizeSearchTerm(searchTerm);
        const cacheKey = CacheKeys.referralHistory(userId, {
            page: safePage,
            limit: safeLimit,
            searchTerm: normalizedSearchTerm,
        });
        return RedisCacheService.getOrSet({
            key: cacheKey,
            ttlSeconds: CACHE_TTL_SECONDS.REFERRAL_HISTORY,
            loader: async () => {
                const skip = (safePage - 1) * safeLimit;
                const userObjectId = new Types.ObjectId(userId);
                // Mandatory customer ownership restriction.
                const query = {
                    referrerUserId: userObjectId,
                };
                // Apply search before pagination.
                if (normalizedSearchTerm) {
                    query.$or = await this.buildCustomerSearchConditions(userObjectId, normalizedSearchTerm);
                }
                const [data, total] = await Promise.all([
                    ReferralReward.find(query)
                        .populate({
                        path: "referredUserId",
                        select: "fullName email phoneNumber",
                    })
                        .select({
                        referredUserId: 1,
                        referrerRewardAmount: 1,
                        referredRewardAmount: 1,
                        status: 1,
                        createdAt: 1,
                    })
                        .sort({
                        createdAt: -1,
                        _id: -1,
                    })
                        .skip(skip)
                        .limit(safeLimit)
                        .lean(),
                    ReferralReward.countDocuments(query),
                ]);
                return {
                    data,
                    total,
                    page: safePage,
                    limit: safeLimit,
                    totalPages: Math.ceil(total / safeLimit),
                };
            },
        });
    }
    static async getReferralRewards(userId, page = 1, limit = 20, status, searchTerm = "") {
        if (userId) {
            this.ensureValidObjectId(userId, "userId");
        }
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
        const normalizedSearchTerm = this.normalizeSearchTerm(searchTerm);
        const cacheKey = CacheKeys.referralRewardList({
            userId,
            status,
            page: safePage,
            limit: safeLimit,
            searchTerm: normalizedSearchTerm,
        });
        return RedisCacheService.getOrSet({
            key: cacheKey,
            ttlSeconds: CACHE_TTL_SECONDS.REFERRAL_REWARD_LIST,
            loader: async () => {
                const skip = (safePage - 1) * safeLimit;
                const query = {};
                // Preserve existing referrer filter.
                if (userId) {
                    query.referrerUserId = userId;
                }
                // Preserve existing reward status filter.
                if (status) {
                    query.status = status;
                }
                // Apply search as an additional condition.
                if (normalizedSearchTerm) {
                    query.$or = await this.buildAdminSearchConditions(normalizedSearchTerm);
                }
                const [data, total] = await Promise.all([
                    ReferralReward.find(query)
                        .populate({
                        path: "bookingId",
                        select: "bookingReference status",
                    })
                        .populate({
                        path: "referredUserId",
                        select: "fullName email phoneNumber",
                    })
                        .sort({
                        createdAt: -1,
                        _id: -1,
                    })
                        .skip(skip)
                        .limit(safeLimit)
                        .lean(),
                    ReferralReward.countDocuments(query),
                ]);
                return {
                    data,
                    total,
                    page: safePage,
                    limit: safeLimit,
                    totalPages: Math.ceil(total / safeLimit),
                };
            },
        });
    }
    static async exportReferralRewardsToCsv(rewardIds) {
        const uniqueRewardIds = [...new Set(rewardIds)];
        // Route validation already protects this, but keeping service validation makes the service safe when called from elsewhere.
        if (uniqueRewardIds.length === 0 || uniqueRewardIds.length > 1000) {
            throw new Error("rewardIds must contain between 1 and 1000 reward IDs");
        }
        if (!uniqueRewardIds.every((id) => Types.ObjectId.isValid(id))) {
            throw new Error("One or more reward IDs are invalid");
        }
        const rewards = await ReferralReward.find({ _id: { $in: uniqueRewardIds } })
            .populate({ path: "referrerUserId", select: "userReference fullName email phoneNumber" })
            .populate({ path: "referredUserId", select: "userReference fullName email phoneNumber" })
            .populate({ path: "bookingId", select: "bookingReference status" })
            .populate({ path: "referrerCouponId", select: "couponCode" })
            .populate({ path: "referredCouponId", select: "couponCode" })
            .sort({ createdAt: -1 })
            .lean();
        if (rewards.length === 0) {
            throw new Error("No referral rewards found for export");
        }
        const getPopulatedValue = (value) => {
            if (value && typeof value === "object" && !Array.isArray(value)) {
                return value;
            }
            return null;
        };
        const headers = [
            "Reward ID",
            "Referrer Reference",
            "Referrer Name",
            "Referrer Email",
            "Referrer Phone",
            "Referred User Reference",
            "Referred User Name",
            "Referred User Email",
            "Referred User Phone",
            "Booking Reference",
            "Booking Status",
            "Referrer Reward Amount",
            "Referred Reward Amount",
            "Referrer Coupon Code",
            "Referred Coupon Code",
            "Reward Status",
            "Created At",
        ];
        const rows = rewards.map((reward) => {
            const referrer = getPopulatedValue(reward.referrerUserId);
            const referredUser = getPopulatedValue(reward.referredUserId);
            const booking = getPopulatedValue(reward.bookingId);
            const referrerCoupon = getPopulatedValue(reward.referrerCouponId);
            const referredCoupon = getPopulatedValue(reward.referredCouponId);
            return [
                reward._id.toString(),
                referrer?.userReference,
                referrer?.fullName,
                referrer?.email,
                referrer?.phoneNumber,
                referredUser?.userReference,
                referredUser?.fullName,
                referredUser?.email,
                referredUser?.phoneNumber,
                booking?.bookingReference,
                booking?.status,
                reward.referrerRewardAmount,
                reward.referredRewardAmount,
                referrerCoupon?.couponCode,
                referredCoupon?.couponCode,
                reward.status,
                reward.createdAt ? new Date(reward.createdAt).toISOString() : "",
            ];
        });
        const csv = [
            headers.map(escapeCsv).join(","),
            ...rows.map((row) => row.map(escapeCsv).join(",")),
        ].join("\n");
        return { csv, total: rewards.length };
    }
}
//# sourceMappingURL=referralreward.service.js.map