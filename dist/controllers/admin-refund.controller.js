import { Booking } from "../models/booking.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
const projection = { _id: 0, bookingId: "$_id", bookingReference: 1, userId: 1, customerName: "$customerDetails.name", paymentStatus: "$payment.status", amountPaid: "$payment.amountPaid", totalRefunded: "$payment.refundAmount", refund: "$payment.refunds" };
const base = [{ $match: { "payment.refunds.0": { $exists: true } } }, { $unwind: "$payment.refunds" }, { $project: projection }];
export async function listAdminRefunds(req, res) {
    try {
        const page = Number(req.query.page || 1), limit = Number(req.query.limit || 17);
        const term = String(req.query.searchTerm || "").trim();
        const pipeline = [...base];
        if (term) {
            const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            pipeline.push({ $match: { $or: [{ bookingReference: regex }, { customerName: regex }, { "refund.refundId": regex }, { "refund.reason": regex }] } });
        }
        if (req.query.source === "AUTOMATIC")
            pipeline.push({ $match: { "refund.refundId": /^AUTO-EXP-/ } });
        if (req.query.source === "MANUAL")
            pipeline.push({ $match: { "refund.refundId": /^REF-/ } });
        if (req.query.paymentStatus)
            pipeline.push({ $match: { paymentStatus: req.query.paymentStatus } });
        const [result] = await Booking.aggregate([...pipeline, { $facet: { data: [{ $sort: { "refund.refundedAt": -1, bookingId: 1, "refund.refundId": 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }], count: [{ $count: "total" }] } }]);
        const total = result?.count?.[0]?.total ?? 0;
        return res.json({ success: true, data: result?.data ?? [], total, totalPages: Math.ceil(total / limit), page });
    }
    catch (error) {
        console.error("Admin refund listing failed", error);
        return res.status(500).json({ success: false, message: "Unable to load refunds" });
    }
}
export async function getAdminRefund(req, res) {
    try {
        const [record] = await Booking.aggregate([{ $match: { "payment.refunds.refundId": req.params.refundId } }, ...base, { $match: { "refund.refundId": req.params.refundId } }, { $limit: 1 }]);
        if (!record)
            return res.status(404).json({ success: false, message: "Refund not found" });
        const transaction = record.refund.walletTransactionId ? await WalletTransaction.findById(record.refund.walletTransactionId).select("walletId ownerId type direction amount balanceBefore balanceAfter bookingId reference createdAt").lean() : null;
        const ledgerMatches = !!transaction && String(transaction.bookingId) === String(record.bookingId) && String(transaction.ownerId) === String(record.userId) && transaction.type === "BOOKING_REFUND" && transaction.direction === "CREDIT" && transaction.amount === record.refund.amount && transaction.reference === record.refund.refundId;
        return res.json({ success: true, data: { ...record, transaction, ledgerMatches } });
    }
    catch (error) {
        console.error("Admin refund detail failed", error);
        return res.status(500).json({ success: false, message: "Unable to load refund" });
    }
}
//# sourceMappingURL=admin-refund.controller.js.map