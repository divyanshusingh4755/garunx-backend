import { Booking } from "../models/booking.model.js";
import { Wallet } from "../models/wallet.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
// Event dates use IST calendar boundaries. Current balances are not period-filtered.
export async function getFinanceOverview(req, res) {
    const start = String(req.query.startDate ?? ""), end = String(req.query.endDate ?? "");
    const parse = (s) => new Date(`${s}T00:00:00+05:30`);
    const valid = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) &&
        Number.isFinite(parse(s).getTime()) &&
        new Date(parse(s).getTime() + 19800000).toISOString().slice(0, 10) === s;
    if (!valid(start) ||
        !valid(end) ||
        start > end ||
        parse(end).getTime() - parse(start).getTime() > 366 * 86400000)
        return res
            .status(400)
            .json({ success: false, message: "Choose a valid date range of at most 367 days" });
    const range = { $gte: parse(start), $lt: new Date(parse(end).getTime() + 86400000) };
    const month = (field) => ({
        $dateToString: { format: "%Y-%m", date: field, timezone: "Asia/Kolkata" },
    });
    try {
        const [payments, refunds, wallets, withdrawals, paidWithdrawals, ledger, discrepancies] = await Promise.all([
            Booking.aggregate([
                {
                    $match: {
                        "payment.paidAt": range,
                        "payment.status": { $in: ["PAID", "PARTIAL_REFUND", "REFUNDED"] },
                    },
                },
                {
                    $group: {
                        _id: month("$payment.paidAt"),
                        count: { $sum: 1 },
                        paid: { $sum: "$payment.amountPaid" },
                        discount: { $sum: "$pricing.discountAmount" },
                        taxSnapshot: { $sum: "$pricing.taxSummary.totalTax" },
                        commissionSnapshot: { $sum: "$pricing.commissionAmount" },
                        coordinatorSnapshot: { $sum: "$pricing.coordinatorPayableAmount" },
                        missingPaid: { $sum: { $cond: [{ $isNumber: "$payment.amountPaid" }, 0, 1] } },
                    },
                },
                { $sort: { _id: 1 } },
            ]),
            Booking.aggregate([
                { $match: { "payment.refunds.refundedAt": range } },
                { $unwind: "$payment.refunds" },
                { $match: { "payment.refunds.refundedAt": range } },
                {
                    $group: {
                        _id: month("$payment.refunds.refundedAt"),
                        count: { $sum: 1 },
                        amount: { $sum: "$payment.refunds.amount" },
                        automatic: {
                            $sum: {
                                $cond: [
                                    {
                                        $regexMatch: {
                                            input: { $ifNull: ["$payment.refunds.refundId", ""] },
                                            regex: "^AUTO-EXP-",
                                        },
                                    },
                                    "$payment.refunds.amount",
                                    0,
                                ],
                            },
                        },
                        manual: {
                            $sum: {
                                $cond: [
                                    {
                                        $regexMatch: {
                                            input: { $ifNull: ["$payment.refunds.refundId", ""] },
                                            regex: "^REF-",
                                        },
                                    },
                                    "$payment.refunds.amount",
                                    0,
                                ],
                            },
                        },
                    },
                },
                { $sort: { _id: 1 } },
            ]),
            Wallet.aggregate([
                {
                    $group: {
                        _id: "$ownerRole",
                        count: { $sum: 1 },
                        available: { $sum: "$availableBalance" },
                        reserved: { $sum: "$reservedBalance" },
                        credits: { $sum: "$lifetimeCredits" },
                        debits: { $sum: "$lifetimeDebits" },
                    },
                },
            ]),
            WithdrawalRequest.aggregate([
                { $match: { status: { $in: ["PENDING", "APPROVED", "PROCESSING"] } } },
                { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
            ]),
            WithdrawalRequest.aggregate([
                { $match: { status: "PAID", paidAt: range } },
                { $group: { _id: month("$paidAt"), count: { $sum: 1 }, amount: { $sum: "$amount" } } },
                { $sort: { _id: 1 } },
            ]),
            WalletTransaction.aggregate([
                { $match: { createdAt: range } },
                {
                    $group: {
                        _id: { type: "$type", direction: "$direction" },
                        count: { $sum: 1 },
                        amount: { $sum: "$amount" },
                    },
                },
            ]),
            Wallet.aggregate([
                {
                    $match: {
                        $expr: {
                            $gt: [
                                {
                                    $abs: {
                                        $subtract: [
                                            { $subtract: ["$lifetimeCredits", "$lifetimeDebits"] },
                                            { $add: ["$availableBalance", "$reservedBalance"] },
                                        ],
                                    },
                                },
                                0.005,
                            ],
                        },
                    },
                },
                { $count: "count" },
            ]),
        ]);
        return res.json({
            success: true,
            data: {
                startDate: start,
                endDate: end,
                timezone: "Asia/Kolkata",
                asOf: new Date(),
                payments,
                refunds,
                wallets,
                withdrawals,
                paidWithdrawals,
                ledger,
                walletBalanceMismatchCount: discrepancies[0]?.count ?? 0,
            },
        });
    }
    catch (error) {
        console.error("Finance overview failed", error);
        return res.status(500).json({ success: false, message: "Unable to load financial overview" });
    }
}
//# sourceMappingURL=admin-finance-overview.controller.js.map