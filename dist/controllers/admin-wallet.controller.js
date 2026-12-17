import { Types } from "mongoose";
import { Wallet } from "../models/wallet.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { User } from "../models/user.model.js";
const ownerFields = "fullName userReference role";
const pagination = (req) => ({ page: Number(req.query.page || 1), limit: Number(req.query.limit || 17) });
const failure = (res, error) => { console.error("Admin wallet read failed", error); return res.status(500).json({ success: false, message: "Unable to load wallet records" }); };
export async function listAdminWallets(req, res) {
    try {
        const { page, limit } = pagination(req);
        const filter = {};
        if (req.query.ownerRole)
            filter.ownerRole = req.query.ownerRole;
        if (req.query.isActive !== undefined)
            filter.isActive = req.query.isActive === "true";
        const term = typeof req.query.searchTerm === "string" ? req.query.searchTerm.trim() : "";
        if (term) {
            const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            const owners = await User.find({ $or: [{ fullName: regex }, { userReference: regex }] }).select("_id").lean();
            filter.$or = [{ ownerId: { $in: owners.map(u => u._id) } }];
            if (/^[a-f0-9]{24}$/i.test(term))
                filter.$or.push({ _id: new Types.ObjectId(term) }, { ownerId: new Types.ObjectId(term) });
        }
        const [data, total] = await Promise.all([Wallet.find(filter).populate("ownerId", ownerFields).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), Wallet.countDocuments(filter)]);
        return res.json({ success: true, data, total, currentPage: page, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }
    catch (error) {
        return failure(res, error);
    }
}
export async function getAdminWallet(req, res) {
    try {
        const data = await Wallet.findById(req.params.walletId).populate("ownerId", ownerFields).lean();
        if (!data)
            return res.status(404).json({ success: false, message: "Wallet not found" });
        return res.json({ success: true, data });
    }
    catch (error) {
        return failure(res, error);
    }
}
export async function getAdminWalletHistory(req, res) {
    try {
        const wallet = await Wallet.findById(req.params.walletId).select("_id").lean();
        if (!wallet)
            return res.status(404).json({ success: false, message: "Wallet not found" });
        const { page, limit } = pagination(req);
        const filter = { walletId: wallet._id };
        const withdrawals = req.params.history === "withdrawals";
        const [data, total] = withdrawals ? await Promise.all([
            WithdrawalRequest.find(filter).select("_id amount status requestedAt paidAt paymentReference createdAt").sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), WithdrawalRequest.countDocuments(filter)
        ]) : await Promise.all([
            WalletTransaction.find(filter).select("_id type direction amount balanceBefore balanceAfter bookingId withdrawalRequestId familyResearchRequestId reference description createdAt").populate("bookingId", "bookingReference").sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), WalletTransaction.countDocuments(filter)
        ]);
        return res.json({ success: true, data, total, currentPage: page, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }
    catch (error) {
        return failure(res, error);
    }
}
const ledgerFields = "_id walletId ownerId ownerRole type direction amount balanceBefore balanceAfter bookingId withdrawalRequestId familyResearchRequestId reference description createdBy createdAt";
export async function listAdminTransactions(req, res) {
    try {
        const { page, limit } = pagination(req);
        const filter = {};
        for (const key of ["ownerRole", "type", "direction"])
            if (typeof req.query[key] === "string")
                filter[key] = req.query[key];
        const term = typeof req.query.searchTerm === "string" ? req.query.searchTerm.trim() : "";
        if (term) {
            const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            const owners = await User.find({ $or: [{ fullName: regex }, { userReference: regex }] }).select("_id").lean();
            const clauses = [{ ownerId: { $in: owners.map(u => u._id) } }, { reference: regex }, { description: regex }];
            if (/^[a-f0-9]{24}$/i.test(term))
                for (const key of ["_id", "walletId", "ownerId", "bookingId", "withdrawalRequestId", "familyResearchRequestId"])
                    clauses.push({ [key]: new Types.ObjectId(term) });
            filter.$or = clauses;
        }
        const [data, total] = await Promise.all([WalletTransaction.find(filter).select(ledgerFields).populate("ownerId", ownerFields).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), WalletTransaction.countDocuments(filter)]);
        return res.json({ success: true, data, total, currentPage: page, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }
    catch (error) {
        return failure(res, error);
    }
}
export async function getAdminTransaction(req, res) {
    try {
        const data = await WalletTransaction.findById(req.params.transactionId).select(ledgerFields).populate("ownerId", ownerFields).lean();
        if (!data)
            return res.status(404).json({ success: false, message: "Transaction not found" });
        return res.json({ success: true, data });
    }
    catch (error) {
        return failure(res, error);
    }
}
//# sourceMappingURL=admin-wallet.controller.js.map