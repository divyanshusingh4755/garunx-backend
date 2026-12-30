import { Booking } from "../models/booking.model.js";
import { User } from "../models/user.model.js";
import { AuditLog } from "../models/audit-log.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { AuthorizationService } from "./authorization.service.js";
import { Role } from "../types/rbac.js";
const RECENT_LIMIT = 5;
const QUERY_TIMEOUT = 10000;
const ACTIVITY_CAPABILITIES = [
    "booking.read",
    "user.read",
    "coordinator.read",
    "finance.overview_read",
    "finance.refund_read",
    "family_research.read",
    "audit.read",
];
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
        console.error(`[Dashboard Activity] ${name} failed:`, error);
        return {
            status: "error",
            data: null,
        };
    }
}
export class DashboardActivityService {
    static async getActivity(adminId) {
        const access = await AuthorizationService.resolve(adminId);
        if (!access) {
            return null;
        }
        const permissions = await Promise.all(ACTIVITY_CAPABILITIES.map((capability) => AuthorizationService.allows(access, capability)));
        const [canReadBookings, canReadUsers, canReadCoordinators, canReadFinance, canReadRefunds, canReadResearch, canReadAudit,] = permissions;
        if (!permissions.some(Boolean)) {
            return null;
        }
        const [bookings, customers, coordinators, payments, refunds, research, audit] = await Promise.all([
            loadSection("bookings", canReadBookings, () => this.getRecentBookings()),
            loadSection("customers", canReadUsers, () => this.getRecentUsers(Role.USER)),
            loadSection("coordinators", canReadCoordinators, () => this.getRecentUsers(Role.COORDINATOR)),
            loadSection("payments", canReadFinance, () => this.getRecentPayments()),
            loadSection("refunds", canReadRefunds, () => this.getRecentRefunds()),
            loadSection("research", canReadResearch, () => this.getRecentResearch()),
            loadSection("audit", canReadAudit, () => this.getRecentAudit()),
        ]);
        return {
            generatedAt: new Date().toISOString(),
            bookings,
            customers,
            coordinators,
            payments,
            refunds,
            research,
            audit,
        };
    }
    static async getRecentBookings() {
        return Booking.aggregate([
            {
                $match: {
                    isDeleted: false,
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
                    bookingReference: 1,
                    createdAt: 1,
                    scheduledAt: 1,
                    status: 1,
                    customerName: "$customerDetails.name",
                    paymentStatus: "$payment.status",
                    coordinatorId: "$assignment.assignedCoordinatorId",
                    services: {
                        $map: {
                            input: {
                                $ifNull: ["$entries", []],
                            },
                            as: "entry",
                            in: {
                                $ifNull: [
                                    "$$entry.serviceConfiguration.serviceSnapshot.name",
                                    {
                                        $ifNull: [
                                            "$$entry.packageConfiguration.packageSnapshot.name",
                                            "Unnamed service",
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                },
            },
            {
                $lookup: {
                    from: User.collection.name,
                    let: {
                        coordinatorId: "$coordinatorId",
                    },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $eq: ["$_id", "$$coordinatorId"],
                                },
                            },
                        },
                        {
                            $project: {
                                _id: 0,
                                fullName: 1,
                            },
                        },
                    ],
                    as: "coordinator",
                },
            },
            {
                $project: {
                    bookingReference: 1,
                    createdAt: 1,
                    scheduledAt: 1,
                    status: 1,
                    customerName: 1,
                    paymentStatus: 1,
                    services: 1,
                    coordinatorName: {
                        $ifNull: [
                            {
                                $arrayElemAt: ["$coordinator.fullName", 0],
                            },
                            null,
                        ],
                    },
                },
            },
        ]).option({
            maxTimeMS: QUERY_TIMEOUT,
        });
    }
    static async getRecentUsers(role) {
        const projection = role === Role.COORDINATOR
            ? {
                _id: 1,
                fullName: 1,
                userReference: 1,
                isActive: 1,
                createdAt: 1,
                "coordinatorProfile.approvalStatus": 1,
            }
            : {
                _id: 1,
                fullName: 1,
                userReference: 1,
                isActive: 1,
                createdAt: 1,
            };
        return User.find({
            role,
        })
            .select(projection)
            .sort({
            createdAt: -1,
            _id: -1,
        })
            .limit(RECENT_LIMIT)
            .maxTimeMS(QUERY_TIMEOUT)
            .lean();
    }
    static async getRecentPayments() {
        return Booking.aggregate([
            {
                $match: {
                    isDeleted: false,
                    "payment.paidAt": {
                        $type: "date",
                    },
                    "payment.status": {
                        $in: ["PAID", "PARTIAL_REFUND", "REFUNDED"],
                    },
                },
            },
            {
                $sort: {
                    "payment.paidAt": -1,
                    _id: -1,
                },
            },
            {
                $limit: RECENT_LIMIT,
            },
            {
                $project: {
                    bookingReference: 1,
                    status: "$payment.status",
                    amount: {
                        $ifNull: ["$payment.amountPaid", null],
                    },
                    currency: {
                        $ifNull: ["$payment.currency", null],
                    },
                    paidAt: "$payment.paidAt",
                    paymentMethod: "$payment.paymentMethod",
                },
            },
        ]).option({
            maxTimeMS: QUERY_TIMEOUT,
        });
    }
    static async getRecentRefunds() {
        return Booking.aggregate([
            {
                $match: {
                    "payment.refunds.0": {
                        $exists: true,
                    },
                },
            },
            {
                $project: {
                    bookingReference: 1,
                    refunds: "$payment.refunds",
                    currency: "$payment.currency",
                },
            },
            {
                $unwind: "$refunds",
            },
            {
                $match: {
                    "refunds.refundedAt": {
                        $type: "date",
                    },
                },
            },
            {
                $sort: {
                    "refunds.refundedAt": -1,
                    _id: -1,
                    "refunds.refundId": -1,
                },
            },
            {
                $limit: RECENT_LIMIT,
            },
            {
                $project: {
                    bookingReference: 1,
                    currency: 1,
                    refundId: "$refunds.refundId",
                    amount: "$refunds.amount",
                    destination: "$refunds.destination",
                    refundedAt: "$refunds.refundedAt",
                },
            },
        ]).option({
            maxTimeMS: QUERY_TIMEOUT,
        });
    }
    static async getRecentResearch() {
        return FamilyResearchRequest.find({})
            .select({
            _id: 1,
            status: 1,
            createdAt: 1,
            relationshipToMember: 1,
            "payment.status": 1,
        })
            .sort({
            createdAt: -1,
            _id: -1,
        })
            .limit(RECENT_LIMIT)
            .maxTimeMS(QUERY_TIMEOUT)
            .lean();
    }
    static async getRecentAudit() {
        return AuditLog.find({
            actorRole: "ADMIN",
        })
            .select({
            _id: 1,
            actorRole: 1,
            action: 1,
            resourceType: 1,
            outcome: 1,
            occurredAt: 1,
        })
            .sort({
            occurredAt: -1,
            _id: -1,
        })
            .limit(RECENT_LIMIT)
            .maxTimeMS(QUERY_TIMEOUT)
            .lean();
    }
}
//# sourceMappingURL=dashboard-activity.service.js.map