import { Booking } from "../models/booking.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { escapeCsv } from "../utils/csv.js";
const projection = {
    _id: 0,
    bookingId: "$_id",
    bookingReference: 1,
    userId: 1,
    customerName: "$customerDetails.name",
    paymentStatus: "$payment.status",
    amountPaid: "$payment.amountPaid",
    totalRefunded: "$payment.refundAmount",
    refund: "$payment.refunds",
};
const base = [
    { $match: { "payment.refunds.0": { $exists: true } } },
    { $unwind: "$payment.refunds" },
    { $project: projection },
];
export async function listAdminRefunds(req, res) {
    try {
        const page = Number(req.query.page || 1), limit = Number(req.query.limit || 17);
        const term = String(req.query.searchTerm || "").trim();
        const pipeline = [...base];
        if (term) {
            const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            pipeline.push({
                $match: {
                    $or: [
                        { bookingReference: regex },
                        { customerName: regex },
                        { "refund.refundId": regex },
                        { "refund.reason": regex },
                    ],
                },
            });
        }
        if (req.query.source === "AUTOMATIC")
            pipeline.push({ $match: { "refund.refundId": /^AUTO-EXP-/ } });
        if (req.query.source === "MANUAL")
            pipeline.push({ $match: { "refund.refundId": /^REF-/ } });
        if (req.query.paymentStatus)
            pipeline.push({ $match: { paymentStatus: req.query.paymentStatus } });
        const [result] = await Booking.aggregate([
            ...pipeline,
            {
                $facet: {
                    data: [
                        { $sort: { "refund.refundedAt": -1, bookingId: 1, "refund.refundId": 1 } },
                        { $skip: (page - 1) * limit },
                        { $limit: limit },
                    ],
                    count: [{ $count: "total" }],
                },
            },
        ]);
        const total = result?.count?.[0]?.total ?? 0;
        return res.json({
            success: true,
            data: result?.data ?? [],
            total,
            totalPages: Math.ceil(total / limit),
            page,
        });
    }
    catch (error) {
        console.error("Admin refund listing failed", error);
        return res.status(500).json({ success: false, message: "Unable to load refunds" });
    }
}
export async function getAdminRefund(req, res) {
    try {
        const [record] = await Booking.aggregate([
            { $match: { "payment.refunds.refundId": req.params.refundId } },
            ...base,
            { $match: { "refund.refundId": req.params.refundId } },
            { $limit: 1 },
        ]);
        if (!record)
            return res.status(404).json({ success: false, message: "Refund not found" });
        const transaction = record.refund.walletTransactionId
            ? await WalletTransaction.findById(record.refund.walletTransactionId)
                .select("walletId ownerId type direction amount balanceBefore balanceAfter bookingId reference createdAt")
                .lean()
            : null;
        const ledgerMatches = !!transaction &&
            String(transaction.bookingId) === String(record.bookingId) &&
            String(transaction.ownerId) === String(record.userId) &&
            transaction.type === "BOOKING_REFUND" &&
            transaction.direction === "CREDIT" &&
            transaction.amount === record.refund.amount &&
            transaction.reference === record.refund.refundId;
        return res.json({ success: true, data: { ...record, transaction, ledgerMatches } });
    }
    catch (error) {
        console.error("Admin refund detail failed", error);
        return res.status(500).json({ success: false, message: "Unable to load refund" });
    }
}
export async function exportAdminRefundsCsv(req, res) {
    try {
        const { refundIds } = req.body;
        if (!Array.isArray(refundIds) ||
            refundIds.length === 0 ||
            refundIds.length > 1000 ||
            refundIds.some((id) => typeof id !== "string" || id.length === 0 || id.length > 100 || id.trim() !== id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid refund IDs",
            });
        }
        const uniqueRefundIds = [...new Set(refundIds)];
        const pipeline = [
            {
                $match: {
                    "payment.refunds.refundId": {
                        $in: uniqueRefundIds,
                    },
                },
            },
            {
                $unwind: "$payment.refunds",
            },
            {
                $match: {
                    "payment.refunds.refundId": {
                        $in: uniqueRefundIds,
                    },
                },
            },
            {
                $project: {
                    _id: 0,
                    refundId: "$payment.refunds.refundId",
                    booking: "$bookingReference",
                    customer: "$customerDetails.name",
                    amount: "$payment.refunds.amount",
                    destination: "$payment.refunds.destination",
                    reason: "$payment.refunds.reason",
                    paymentStatus: "$payment.status",
                    refundedAt: "$payment.refunds.refundedAt",
                },
            },
        ];
        const refunds = await Booking.aggregate(pipeline).option({ maxTimeMS: 15000 });
        const refundMap = new Map();
        for (const refund of refunds) {
            if (refundMap.has(refund.refundId)) {
                return res.status(409).json({
                    success: false,
                    message: "Duplicate refund references found",
                });
            }
            refundMap.set(refund.refundId, refund);
        }
        if (uniqueRefundIds.some((id) => !refundMap.has(id))) {
            return res.status(404).json({
                success: false,
                message: "One or more refunds are unavailable for export",
            });
        }
        const getSource = (refundId) => {
            if (refundId.startsWith("AUTO-EXP-")) {
                return "Automatic";
            }
            if (refundId.startsWith("REF-")) {
                return "Manual";
            }
            return "Unknown";
        };
        const headers = [
            "refundId",
            "booking",
            "customer",
            "amount",
            "source",
            "destination",
            "reason",
            "paymentStatus",
            "refundedAt",
        ];
        const rows = uniqueRefundIds.map((id) => {
            const refund = refundMap.get(id);
            const amount = typeof refund.amount === "number" && Number.isFinite(refund.amount) ? refund.amount : null;
            return [
                refund.refundId,
                refund.booking,
                refund.customer,
                amount,
                getSource(refund.refundId),
                refund.destination,
                refund.reason,
                refund.paymentStatus,
                refund.refundedAt,
            ]
                .map(escapeCsv)
                .join(",");
        });
        const csv = [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
        const date = new Date().toISOString().slice(0, 10);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="booking-refunds-${date}.csv"`);
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Export-Count", String(rows.length));
        return res.status(200).send("\uFEFF" + csv);
    }
    catch (error) {
        console.error("Admin refund export failed", error);
        return res.status(500).json({
            success: false,
            message: "Unable to export refunds",
        });
    }
}
//# sourceMappingURL=admin-refund.controller.js.map