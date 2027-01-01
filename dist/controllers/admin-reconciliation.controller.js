import { Booking } from "../models/booking.model.js";
import { Wallet } from "../models/wallet.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { escapeRegex } from "../utils/escapeRegex.js";
// Amounts are INR. Half-paise tolerance avoids binary floating point noise.
const mismatch = (a, b) => ({
    $cond: [
        { $and: [{ $isNumber: a }, { $isNumber: b }] },
        { $gt: [{ $abs: { $subtract: [a, b] } }, 0.005] },
        true,
    ],
});
const different = (a, b) => ({ $ne: [{ $ifNull: [a, null] }, { $ifNull: [b, null] }] });
const issue = (code, condition) => ({ $cond: [condition, [code], []] });
const lookup = (from, localField, foreignField, as) => ({
    $lookup: { from, localField, foreignField, as },
});
const finish = (checks, fields) => [
    { $set: { issues: { $concatArrays: checks } } },
    { $match: { "issues.0": { $exists: true } } },
    { $project: { ...fields, issues: 1 } },
];
const reconciliationSearchFields = {
    wallets: ["_id", "ownerId", "ownerRole"],
    withdrawals: ["_id", "walletId", "ownerId", "status", "transactionId"],
    refunds: ["_id", "bookingReference", "refundId", "transactionId"],
    bookings: ["_id", "bookingReference", "transactionId"],
    ledger: ["_id", "walletId", "bookingId", "withdrawalRequestId", "type"],
    duplicates: ["_id", "transactionId"],
};
const buildReconciliationSearchStage = (category, searchTerm) => {
    const normalizedTerm = searchTerm.trim();
    const regex = escapeRegex(normalizedTerm);
    const issueRegex = escapeRegex(normalizedTerm.replace(/\s+/g, "_"));
    const fields = reconciliationSearchFields[category] ?? [];
    return {
        $match: {
            $or: [
                {
                    issues: {
                        $regex: issueRegex,
                        $options: "i",
                    },
                },
                ...fields.map((field) => ({
                    $expr: {
                        $regexMatch: {
                            input: {
                                $convert: {
                                    input: `$${field}`,
                                    to: "string",
                                    onError: "",
                                    onNull: "",
                                },
                            },
                            regex,
                            options: "i",
                        },
                    },
                })),
            ],
        },
    };
};
export async function getAdminReconciliation(req, res) {
    const category = String(req.query.category || "wallets"), page = Number(req.query.page || 1), limit = Number(req.query.limit || 17);
    if (!Number.isInteger(page) ||
        page < 1 ||
        page > 100000 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100)
        return res.status(400).json({ success: false, message: "Invalid pagination" });
    const searchTerm = typeof req.query.searchTerm === "string" ? req.query.searchTerm.trim() : "";
    const tx = WalletTransaction.collection.name, wd = WithdrawalRequest.collection.name, wa = Wallet.collection.name, bk = Booking.collection.name;
    let pipeline;
    let model;
    switch (category) {
        case "wallets":
            model = Wallet;
            pipeline = [
                {
                    $lookup: {
                        from: tx,
                        let: { id: "$_id" },
                        pipeline: [
                            { $match: { $expr: { $eq: ["$walletId", "$$id"] } } },
                            {
                                $group: {
                                    _id: null,
                                    credits: { $sum: { $cond: [{ $eq: ["$direction", "CREDIT"] }, "$amount", 0] } },
                                    debits: { $sum: { $cond: [{ $eq: ["$direction", "DEBIT"] }, "$amount", 0] } },
                                },
                            },
                        ],
                        as: "ledger",
                    },
                },
                {
                    $lookup: {
                        from: wd,
                        let: { id: "$_id" },
                        pipeline: [
                            {
                                $match: {
                                    status: { $in: ["PENDING", "APPROVED", "PROCESSING"] },
                                    $expr: { $eq: ["$walletId", "$$id"] },
                                },
                            },
                            { $group: { _id: null, amount: { $sum: "$amount" } } },
                        ],
                        as: "open",
                    },
                },
                {
                    $set: {
                        expectedReserved: { $ifNull: [{ $first: "$open.amount" }, 0] },
                        ledgerCredits: { $ifNull: [{ $first: "$ledger.credits" }, 0] },
                        ledgerDebits: { $ifNull: [{ $first: "$ledger.debits" }, 0] },
                        expectedBalance: { $subtract: ["$lifetimeCredits", "$lifetimeDebits"] },
                        actualBalance: { $add: ["$availableBalance", "$reservedBalance"] },
                    },
                },
                ...finish([
                    issue("BALANCE_MISMATCH", mismatch("$expectedBalance", "$actualBalance")),
                    issue("RESERVATION_MISMATCH", mismatch("$expectedReserved", "$reservedBalance")),
                    issue("CREDIT_TOTAL_MISMATCH", mismatch("$ledgerCredits", "$lifetimeCredits")),
                    issue("DEBIT_TOTAL_MISMATCH", mismatch("$ledgerDebits", "$lifetimeDebits")),
                ], {
                    ownerId: 1,
                    ownerRole: 1,
                    expectedBalance: 1,
                    actualBalance: 1,
                    expectedReserved: 1,
                    reservedBalance: 1,
                    ledgerCredits: 1,
                    lifetimeCredits: 1,
                    ledgerDebits: 1,
                    lifetimeDebits: 1,
                }),
            ];
            break;
        case "withdrawals":
            model = WithdrawalRequest;
            pipeline = [
                lookup(wa, "walletId", "_id", "wallet"),
                {
                    $lookup: {
                        from: tx,
                        let: { id: "$_id" },
                        pipeline: [
                            { $match: { type: "WITHDRAWAL", $expr: { $eq: ["$withdrawalRequestId", "$$id"] } } },
                        ],
                        as: "entries",
                    },
                },
                {
                    $set: {
                        entry: { $first: "$entries" },
                        w: { $first: "$wallet" },
                        entryCount: { $size: "$entries" },
                    },
                },
                ...finish([
                    issue("WALLET_MISMATCH", {
                        $or: [different("$w.ownerId", "$ownerId"), different("$w.ownerRole", "$ownerRole")],
                    }),
                    issue("SETTLEMENT_COUNT", different("$entryCount", { $cond: [{ $eq: ["$status", "PAID"] }, 1, 0] })),
                    issue("SETTLEMENT_MISMATCH", {
                        $and: [
                            { $eq: ["$status", "PAID"] },
                            {
                                $or: [
                                    mismatch("$amount", "$entry.amount"),
                                    different("$entry.walletId", "$walletId"),
                                    different("$entry.ownerId", "$ownerId"),
                                    different("$entry.ownerRole", "$ownerRole"),
                                    different("$entry.direction", "DEBIT"),
                                ],
                            },
                        ],
                    }),
                ], {
                    walletId: 1,
                    ownerId: 1,
                    status: 1,
                    amount: 1,
                    ledgerAmount: "$entry.amount",
                    transactionId: "$entry._id",
                    entryCount: 1,
                }),
            ];
            break;
        case "refunds":
            model = Booking;
            pipeline = [
                { $unwind: "$payment.refunds" },
                lookup(tx, "payment.refunds.walletTransactionId", "_id", "entries"),
                { $set: { entry: { $first: "$entries" } } },
                ...finish([
                    issue("REFUND_LEDGER_MISMATCH", {
                        $or: [
                            mismatch("$payment.refunds.amount", "$entry.amount"),
                            different("$entry.bookingId", "$_id"),
                            different("$entry.ownerId", "$userId"),
                            different("$entry.ownerRole", "USER"),
                            different("$entry.type", "BOOKING_REFUND"),
                            different("$entry.direction", "CREDIT"),
                            different("$entry.reference", "$payment.refunds.refundId"),
                        ],
                    }),
                ], {
                    bookingReference: 1,
                    refundId: "$payment.refunds.refundId",
                    amount: "$payment.refunds.amount",
                    ledgerAmount: "$entry.amount",
                    transactionId: "$entry._id",
                }),
            ];
            break;
        case "bookings":
            model = Booking;
            pipeline = [
                {
                    $match: {
                        $or: [
                            { "coordinatorSettlement.status": { $in: ["CREDITED", "REVERSED"] } },
                            { "payment.refunds.0": { $exists: true } },
                        ],
                    },
                },
                lookup(tx, "coordinatorSettlement.walletTransactionId", "_id", "entries"),
                {
                    $set: { entry: { $first: "$entries" }, refundTotal: { $sum: "$payment.refunds.amount" } },
                },
                ...finish([
                    issue("REFUND_TOTAL_MISMATCH", mismatch("$refundTotal", { $ifNull: ["$payment.refundAmount", 0] })),
                    issue("REFUND_EXCEEDS_PAYMENT", {
                        $and: [
                            { $gt: ["$refundTotal", 0] },
                            {
                                $or: [
                                    { $not: [{ $isNumber: "$payment.amountPaid" }] },
                                    { $gt: [{ $subtract: ["$refundTotal", "$payment.amountPaid"] }, 0.005] },
                                ],
                            },
                        ],
                    }),
                    issue("EARNING_LEDGER_MISMATCH", {
                        $and: [
                            { $in: ["$coordinatorSettlement.status", ["CREDITED", "REVERSED"]] },
                            {
                                $or: [
                                    mismatch("$coordinatorSettlement.payableAmount", "$entry.amount"),
                                    different("$entry.bookingId", "$_id"),
                                    different("$entry.ownerId", "$coordinatorSettlement.coordinatorId"),
                                    different("$entry.ownerRole", "COORDINATOR"),
                                    different("$entry.type", "COORDINATOR_EARNING"),
                                    different("$entry.direction", "CREDIT"),
                                ],
                            },
                        ],
                    }),
                ], {
                    bookingReference: 1,
                    amountPaid: "$payment.amountPaid",
                    refundTotal: 1,
                    recordedRefundTotal: "$payment.refundAmount",
                    payableAmount: "$coordinatorSettlement.payableAmount",
                    ledgerAmount: "$entry.amount",
                    transactionId: "$entry._id",
                }),
            ];
            break;
        case "ledger":
            model = WalletTransaction;
            pipeline = [
                lookup(wa, "walletId", "_id", "wallet"),
                lookup(bk, "bookingId", "_id", "booking"),
                lookup(wd, "withdrawalRequestId", "_id", "withdrawal"),
                {
                    $set: {
                        w: { $first: "$wallet" },
                        b: { $first: "$booking" },
                        r: { $first: "$withdrawal" },
                    },
                },
                ...finish([
                    issue("WALLET_OWNER_MISMATCH", {
                        $or: [different("$w.ownerId", "$ownerId"), different("$w.ownerRole", "$ownerRole")],
                    }),
                    issue("UNLINKED_BOOKING_REFUND", {
                        $and: [
                            { $eq: ["$type", "BOOKING_REFUND"] },
                            {
                                $not: [
                                    { $in: ["$_id", { $ifNull: ["$b.payment.refunds.walletTransactionId", []] }] },
                                ],
                            },
                        ],
                    }),
                    issue("UNLINKED_EARNING", {
                        $and: [
                            { $eq: ["$type", "COORDINATOR_EARNING"] },
                            different("$_id", "$b.coordinatorSettlement.walletTransactionId"),
                        ],
                    }),
                    issue("UNLINKED_EARNING_REVERSAL", {
                        $and: [
                            { $eq: ["$type", "COORDINATOR_EARNING_REVERSAL"] },
                            {
                                $or: [
                                    {
                                        $not: [
                                            {
                                                $in: [
                                                    "$_id",
                                                    {
                                                        $ifNull: [
                                                            "$b.coordinatorSettlement.reversalWalletTransactionIds",
                                                            [],
                                                        ],
                                                    },
                                                ],
                                            },
                                        ],
                                    },
                                    different("$ownerId", "$b.coordinatorSettlement.coordinatorId"),
                                    different("$direction", "DEBIT"),
                                    different("$ownerRole", "COORDINATOR"),
                                ],
                            },
                        ],
                    }),
                    issue("UNLINKED_WITHDRAWAL", {
                        $and: [{ $eq: ["$type", "WITHDRAWAL"] }, different("$r.status", "PAID")],
                    }),
                ], { walletId: 1, bookingId: 1, withdrawalRequestId: 1, amount: 1, type: 1 }),
            ];
            break;
        case "duplicates":
            model = WalletTransaction;
            pipeline = [
                {
                    $group: {
                        _id: "$idempotencyKey",
                        count: { $sum: 1 },
                        amount: { $sum: "$amount" },
                        transactionId: { $first: "$_id" },
                    },
                },
                { $match: { count: { $gt: 1 } } },
                {
                    $project: {
                        _id: 1,
                        count: 1,
                        amount: 1,
                        transactionId: 1,
                        issues: { $literal: ["DUPLICATE_IDEMPOTENCY_KEY"] },
                    },
                },
            ];
            break;
        default:
            return res.status(400).json({ success: false, message: "Unknown reconciliation category" });
    }
    try {
        const searchStages = searchTerm
            ? [buildReconciliationSearchStage(category, searchTerm)]
            : [];
        const [result] = await model
            .aggregate([
            ...pipeline,
            ...searchStages,
            {
                $facet: {
                    data: [
                        {
                            $sort: {
                                _id: 1,
                                refundId: 1,
                            },
                        },
                        {
                            $skip: (page - 1) * limit,
                        },
                        {
                            $limit: limit,
                        },
                    ],
                    count: [
                        {
                            $count: "total",
                        },
                    ],
                },
            },
        ])
            .option({
            maxTimeMS: 20000,
            allowDiskUse: true,
        });
        return res.json({
            success: true,
            data: result?.data ?? [],
            total: result?.count?.[0]?.total ?? 0,
            page,
            asOf: new Date(),
        });
    }
    catch (error) {
        console.error("Reconciliation failed", error);
        return res.status(500).json({
            success: false,
            message: "Unable to complete reconciliation check",
        });
    }
}
//# sourceMappingURL=admin-reconciliation.controller.js.map