import { User } from "../models/user.model.js";
import { Booking } from "../models/booking.model.js";
import { Location } from "../models/location.model.js";
import { Role } from "../types/rbac.js";
import { ApprovalStatus, AvailabilityStatus, VerificationStatus } from "../types/enums.js";
import { AuthorizationService } from "./authorization.service.js";
const AGGREGATION_TIMEOUT = 15000;
function buildDistribution(statuses, rows) {
    const counts = new Map(rows.map((row) => [row._id, row.count]));
    const result = statuses.map((status) => ({
        status,
        count: counts.get(status) ?? 0,
    }));
    const unknown = rows
        .filter((row) => !statuses.includes(String(row._id)))
        .reduce((total, row) => total + row.count, 0);
    if (unknown > 0) {
        result.push({
            status: "UNKNOWN",
            count: unknown,
        });
    }
    return result;
}
function percentage(numerator, denominator) {
    if (denominator === 0) {
        return null;
    }
    return Number(((numerator / denominator) * 100).toFixed(2));
}
export class DashboardCoordinatorService {
    static async getAnalytics(adminId) {
        const access = await AuthorizationService.resolve(adminId);
        if (!access || !(await AuthorizationService.allows(access, "coordinator.read"))) {
            return null;
        }
        const [canReadBookings, canReadLocations] = await Promise.all([
            AuthorizationService.allows(access, "booking.read"),
            AuthorizationService.allows(access, "location.read"),
        ]);
        const now = new Date();
        const coordinatorResult = await User.aggregate([
            {
                $match: {
                    role: Role.COORDINATOR,
                },
            },
            {
                $project: {
                    fullName: 1,
                    userReference: 1,
                    isActive: 1,
                    isComplete: 1,
                    isOtpVerified: 1,
                    isDocumentVerified: 1,
                    isBankDocumentVerified: 1,
                    "documentVerification.status": 1,
                    "bankDocumentVerification.status": 1,
                    coordinatorProfile: 1,
                },
            },
            {
                $facet: {
                    summary: [
                        {
                            $group: {
                                _id: null,
                                total: {
                                    $sum: 1,
                                },
                                active: {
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
                                approved: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: ["$coordinatorProfile.approvalStatus", ApprovalStatus.APPROVED],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                available: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $and: [
                                                    {
                                                        $eq: ["$isActive", true],
                                                    },
                                                    {
                                                        $eq: [
                                                            "$coordinatorProfile.availabilityStatus",
                                                            AvailabilityStatus.AVAILABLE,
                                                        ],
                                                    },
                                                ],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                ratingSum: {
                                    $sum: {
                                        $ifNull: ["$coordinatorProfile.ratingSum", 0],
                                    },
                                },
                                totalRatings: {
                                    $sum: {
                                        $ifNull: ["$coordinatorProfile.totalRatings", 0],
                                    },
                                },
                            },
                        },
                    ],
                    approvalStatuses: [
                        {
                            $group: {
                                _id: "$coordinatorProfile.approvalStatus",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    availabilityStatuses: [
                        {
                            $match: {
                                isActive: true,
                            },
                        },
                        {
                            $group: {
                                _id: "$coordinatorProfile.availabilityStatus",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    identityStatuses: [
                        {
                            $group: {
                                _id: "$documentVerification.status",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    bankStatuses: [
                        {
                            $group: {
                                _id: "$bankDocumentVerification.status",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    autoAssignmentCandidates: [
                        {
                            $match: {
                                isActive: true,
                                isComplete: true,
                                isOtpVerified: true,
                                isDocumentVerified: true,
                                isBankDocumentVerified: true,
                                "coordinatorProfile.approvalStatus": ApprovalStatus.APPROVED,
                                "coordinatorProfile.availabilityStatus": AvailabilityStatus.AVAILABLE,
                                "coordinatorProfile.autoAssignmentEnabled": true,
                                "coordinatorProfile.serviceableLocations.0": {
                                    $exists: true,
                                },
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                    topRated: [
                        {
                            $match: {
                                isActive: true,
                                "coordinatorProfile.approvalStatus": ApprovalStatus.APPROVED,
                                "coordinatorProfile.totalRatings": {
                                    $gte: 1,
                                },
                            },
                        },
                        {
                            $sort: {
                                "coordinatorProfile.averageRating": -1,
                                "coordinatorProfile.totalRatings": -1,
                                _id: 1,
                            },
                        },
                        {
                            $limit: 5,
                        },
                        {
                            $project: {
                                fullName: 1,
                                userReference: 1,
                                averageRating: "$coordinatorProfile.averageRating",
                                totalRatings: "$coordinatorProfile.totalRatings",
                            },
                        },
                    ],
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        const result = coordinatorResult[0];
        const summary = result?.summary?.[0] ?? {
            total: 0,
            active: 0,
            approved: 0,
            available: 0,
            ratingSum: 0,
            totalRatings: 0,
        };
        const baseData = {
            generatedAt: now.toISOString(),
            summary: {
                total: summary.total,
                active: summary.active,
                inactive: summary.total - summary.active,
                approved: summary.approved,
                available: summary.available,
                autoAssignmentCandidates: result?.autoAssignmentCandidates?.[0]?.count ?? 0,
                averageRating: summary.totalRatings > 0
                    ? Number((summary.ratingSum / summary.totalRatings).toFixed(2))
                    : null,
                totalRatings: summary.totalRatings,
            },
            approvalStatuses: buildDistribution(Object.values(ApprovalStatus), result?.approvalStatuses ?? []),
            availabilityStatuses: buildDistribution(Object.values(AvailabilityStatus), result?.availabilityStatuses ?? []),
            identityStatuses: buildDistribution(Object.values(VerificationStatus), result?.identityStatuses ?? []),
            bankStatuses: buildDistribution(Object.values(VerificationStatus), result?.bankStatuses ?? []),
            topRated: result?.topRated ?? [],
        };
        const [performance, coverage] = await Promise.all([
            canReadBookings
                ? this.getBookingPerformance()
                    .then((data) => ({
                    status: "success",
                    data,
                }))
                    .catch((error) => {
                    console.error("Coordinator performance failed:", error);
                    return {
                        status: "error",
                        data: null,
                    };
                })
                : Promise.resolve({
                    status: "forbidden",
                    data: null,
                }),
            canReadLocations
                ? this.getLocationCoverage()
                    .then((data) => ({
                    status: "success",
                    data,
                }))
                    .catch((error) => {
                    console.error("Coordinator coverage failed:", error);
                    return {
                        status: "error",
                        data: null,
                    };
                })
                : Promise.resolve({
                    status: "forbidden",
                    data: null,
                }),
        ]);
        return {
            ...baseData,
            performance,
            coverage,
        };
    }
    static async getBookingPerformance() {
        const results = await Booking.aggregate([
            {
                $match: {
                    isDeleted: false,
                },
            },
            {
                $facet: {
                    assignmentRequests: [
                        {
                            $unwind: "$assignment.requests",
                        },
                        {
                            $group: {
                                _id: "$assignment.requests.status",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    workload: [
                        {
                            $match: {
                                "assignment.assignedCoordinatorId": {
                                    $type: "objectId",
                                },
                                "assignment.status": "ACCEPTED",
                                status: {
                                    $in: ["ASSIGNED", "IN_PROGRESS"],
                                },
                            },
                        },
                        {
                            $group: {
                                _id: "$assignment.assignedCoordinatorId",
                                assigned: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: ["$status", "ASSIGNED"],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                inProgress: {
                                    $sum: {
                                        $cond: [
                                            {
                                                $eq: ["$status", "IN_PROGRESS"],
                                            },
                                            1,
                                            0,
                                        ],
                                    },
                                },
                                total: {
                                    $sum: 1,
                                },
                            },
                        },
                        {
                            $sort: {
                                total: -1,
                                _id: 1,
                            },
                        },
                        {
                            $limit: 10,
                        },
                        {
                            $lookup: {
                                from: User.collection.name,
                                localField: "_id",
                                foreignField: "_id",
                                as: "coordinator",
                            },
                        },
                        {
                            $project: {
                                assigned: 1,
                                inProgress: 1,
                                total: 1,
                                fullName: {
                                    $ifNull: [
                                        {
                                            $arrayElemAt: ["$coordinator.fullName", 0],
                                        },
                                        "Unknown coordinator",
                                    ],
                                },
                                userReference: {
                                    $arrayElemAt: ["$coordinator.userReference", 0],
                                },
                            },
                        },
                    ],
                    completedBookings: [
                        {
                            $match: {
                                status: "COMPLETED",
                                "assignment.assignedCoordinatorId": {
                                    $type: "objectId",
                                },
                            },
                        },
                        {
                            $count: "count",
                        },
                    ],
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        const result = results[0];
        const requestStatuses = buildDistribution(["PENDING", "ACCEPTED", "REJECTED", "EXPIRED", "SUPERSEDED", "CANCELLED"], result?.assignmentRequests ?? []);
        const getCount = (status) => requestStatuses.find((item) => item.status === status)?.count ?? 0;
        const accepted = getCount("ACCEPTED");
        const rejected = getCount("REJECTED");
        const expired = getCount("EXPIRED");
        return {
            accepted,
            rejected,
            expired,
            acceptanceRate: percentage(accepted, accepted + rejected),
            requestStatuses,
            completedBookings: result?.completedBookings?.[0]?.count ?? 0,
            workload: result?.workload ?? [],
        };
    }
    static async getLocationCoverage() {
        const rows = await User.aggregate([
            {
                $match: {
                    role: Role.COORDINATOR,
                    isActive: true,
                    "coordinatorProfile.approvalStatus": ApprovalStatus.APPROVED,
                },
            },
            {
                $unwind: "$coordinatorProfile.serviceableLocations",
            },
            {
                $match: {
                    "coordinatorProfile.serviceableLocations.locationId": {
                        $type: "objectId",
                    },
                },
            },
            // Count each coordinator only once
            // for each serviceable location.
            {
                $group: {
                    _id: {
                        coordinatorId: "$_id",
                        locationId: "$coordinatorProfile.serviceableLocations.locationId",
                    },
                },
            },
            {
                $group: {
                    _id: "$_id.locationId",
                    count: {
                        $sum: 1,
                    },
                },
            },
            {
                $lookup: {
                    from: Location.collection.name,
                    localField: "_id",
                    foreignField: "_id",
                    as: "location",
                },
            },
            {
                $unwind: "$location",
            },
            {
                $match: {
                    "location.isActive": true,
                },
            },
            {
                $project: {
                    name: "$location.name",
                    count: 1,
                },
            },
            {
                $sort: {
                    count: -1,
                    name: 1,
                    _id: 1,
                },
            },
            {
                $facet: {
                    topLocations: [
                        {
                            $limit: 10,
                        },
                    ],
                    coveredLocations: [
                        {
                            $count: "count",
                        },
                    ],
                },
            },
        ]).option({
            maxTimeMS: AGGREGATION_TIMEOUT,
        });
        return {
            topLocations: rows[0]?.topLocations ?? [],
            coveredLocations: rows[0]?.coveredLocations?.[0]?.count ?? 0,
        };
    }
}
//# sourceMappingURL=dashboard-coordinator.service.js.map