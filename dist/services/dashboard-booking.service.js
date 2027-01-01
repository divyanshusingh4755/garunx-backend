import { getBookingFinancials } from "./dashboard-booking-finance.service.js";
import { Booking } from "../models/booking.model.js";
const BOOKING_STATUSES = [
    "PENDING_PAYMENT",
    "CONFIRMED",
    "ASSIGNMENT_PENDING",
    "ASSIGNED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
    "EXPIRED",
];
const PAYMENT_STATUSES = [
    "PENDING",
    "PROCESSING",
    "PAID",
    "FAILED",
    "PARTIAL_REFUND",
    "REFUNDED",
];
function buildDistribution(statuses, rows) {
    const counts = new Map(rows.map((row) => [row._id, row.count]));
    const distribution = statuses.map((status) => ({
        status,
        count: counts.get(status) ?? 0,
    }));
    // Preserve unexpected legacy statuses
    // instead of silently dropping them.
    const unknownCount = rows
        .filter((row) => !statuses.includes(String(row._id)))
        .reduce((sum, row) => sum + row.count, 0);
    if (unknownCount > 0) {
        distribution.push({
            status: "UNKNOWN",
            count: unknownCount,
        });
    }
    return distribution;
}
function percentage(count, total) {
    if (total === 0) {
        return 0;
    }
    return Number(((count / total) * 100).toFixed(2));
}
export class DashboardBookingService {
    static async getAnalytics(buckets) {
        const firstBucket = buckets[0];
        const lastBucket = buckets[buckets.length - 1];
        const result = await Booking.aggregate([
            {
                $match: {
                    isDeleted: false,
                    createdAt: {
                        $gte: firstBucket.fromDate,
                        $lte: lastBucket.toDate,
                    },
                },
            },
            {
                $project: {
                    createdAt: 1,
                    status: 1,
                    "payment.status": 1,
                },
            },
            {
                $facet: {
                    trends: [
                        {
                            $group: {
                                _id: {
                                    $switch: {
                                        branches: buckets.map((bucket, index) => ({
                                            case: {
                                                $and: [
                                                    {
                                                        $gte: ["$createdAt", bucket.fromDate],
                                                    },
                                                    {
                                                        $lte: ["$createdAt", bucket.toDate],
                                                    },
                                                ],
                                            },
                                            then: index,
                                        })),
                                        default: -1,
                                    },
                                },
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    bookingStatuses: [
                        {
                            $group: {
                                _id: "$status",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                    paymentStatuses: [
                        {
                            $group: {
                                _id: "$payment.status",
                                count: {
                                    $sum: 1,
                                },
                            },
                        },
                    ],
                },
            },
        ]).option({
            maxTimeMS: 15000,
        });
        const data = result[0] ?? {
            trends: [],
            bookingStatuses: [],
            paymentStatuses: [],
        };
        const trendMap = new Map(data.trends.map((row) => [row._id, row.count]));
        const trends = buckets.map((bucket, index) => ({
            label: bucket.label,
            fromDate: bucket.fromDate.toISOString(),
            toDate: bucket.toDate.toISOString(),
            count: trendMap.get(index) ?? 0,
        }));
        const bookingStatuses = buildDistribution(BOOKING_STATUSES, data.bookingStatuses);
        const paymentStatuses = buildDistribution(PAYMENT_STATUSES, data.paymentStatuses);
        const totalBookings = bookingStatuses.reduce((sum, item) => sum + item.count, 0);
        const getBookingCount = (status) => bookingStatuses.find((item) => item.status === status)?.count ?? 0;
        const completed = getBookingCount("COMPLETED");
        const cancelled = getBookingCount("CANCELLED");
        const expired = getBookingCount("EXPIRED");
        // The date range is a booking-created cohort, NOT a cashflow ledger.
        const financials = await getBookingFinancials({
            from: firstBucket.fromDate,
            to: lastBucket.toDate,
        })
            .then((data) => ({ status: "success", data }))
            .catch(() => ({ status: "error", message: "Booking financials unavailable" }));
        return {
            financials,
            period: {
                fromDate: firstBucket.fromDate.toISOString(),
                toDate: lastBucket.toDate.toISOString(),
            },
            summary: {
                totalBookings,
                completed,
                cancelled,
                expired,
                completionRate: percentage(completed, totalBookings),
                cancellationRate: percentage(cancelled, totalBookings),
                expiryRate: percentage(expired, totalBookings),
            },
            trends,
            bookingStatuses,
            paymentStatuses,
        };
    }
}
//# sourceMappingURL=dashboard-booking.service.js.map