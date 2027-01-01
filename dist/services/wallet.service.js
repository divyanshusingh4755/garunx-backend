import { AuditLogService } from "./audit-log.service.js";
import { Types } from "mongoose";
import { Role } from "../types/rbac.js";
import { Wallet } from "../models/wallet.model.js";
import { User } from "../models/user.model.js";
import { WalletTransaction, } from "../models/wallet-transaction.model.js";
import { OutboxService } from "./outbox.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { Booking } from "../models/booking.model.js";
import { escapeRegex } from "../utils/escapeRegex.js";
export class WalletService {
    static round(value) {
        return Math.round((value + Number.EPSILON) * 100) / 100;
    }
    static normalizedObjectId(value, fieldName) {
        if (value instanceof Types.ObjectId) {
            return value;
        }
        if (!Types.ObjectId.isValid(value)) {
            throw new Error(`Invalid ${fieldName}`);
        }
        return new Types.ObjectId(value);
    }
    static validateAmount(amount) {
        if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
            throw new Error("Wallet amount must be greater than zero");
        }
        const rounded = this.round(amount);
        if (rounded <= 0) {
            throw new Error("Wallet amount must be greater than zero");
        }
        return rounded;
    }
    static validateOwnerRole(ownerRole) {
        if (ownerRole !== Role.USER && ownerRole !== Role.COORDINATOR) {
            throw new Error("Wallet is only available for USER or COORDINATOR");
        }
    }
    // Returns wallet if present. Otherwise creates it. Must always be called inside the caller's transaction
    static async getOrCreateWallet(params) {
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        this.validateOwnerRole(params.ownerRole);
        const user = await User.findOne({ _id: ownerId, role: params.ownerRole, isActive: true })
            .select("_id role")
            .session(params.session)
            .lean();
        if (!user) {
            throw new Error(`${params.ownerRole} not found or inactive`);
        }
        let wallet = await Wallet.findOne({ ownerId, ownerRole: params.ownerRole }).session(params.session);
        if (wallet) {
            if (!wallet.isActive) {
                throw new Error("Wallet is inactive");
            }
            return wallet;
        }
        try {
            const [createdWallet] = await Wallet.create([
                {
                    ownerId,
                    ownerRole: params.ownerRole,
                    availableBalance: 0,
                    reservedBalance: 0,
                    lifetimeCredits: 0,
                    lifetimeDebits: 0,
                    currency: "INR",
                    isActive: true,
                },
            ], {
                session: params.session,
            });
            if (!createdWallet) {
                throw new Error("Failed to create wallet");
            }
            return createdWallet;
        }
        catch (error) {
            // Concurrent requests may both try to create the wallet. Becuase ownerId + ownerRole has a unique index, one succeeds and one may receive duplicate key. Re-read the wallet instead of failing.
            if (error?.code === 11000) {
                wallet = await Wallet.findOne({ ownerId, ownerRole: params.ownerRole }).session(params.session);
                if (!wallet) {
                    throw error;
                }
                return wallet;
            }
            throw error;
        }
    }
    // CREDIT: User booking refund, Coordinator booking earning. Admin credit adjustment
    static async credit(params) {
        const amount = this.validateAmount(params.amount);
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        this.validateOwnerRole(params.ownerRole);
        if (!params.idempotencyKey?.trim()) {
            throw new Error("Wallet idempotency key is required");
        }
        // Check idempotency before changing balance.
        const existingTransaction = await WalletTransaction.findOne({
            idempotencyKey: params.idempotencyKey.trim(),
        }).session(params.session);
        if (existingTransaction) {
            if (String(existingTransaction.ownerId) !== String(ownerId) ||
                existingTransaction.ownerRole !== params.ownerRole ||
                existingTransaction.amount !== amount ||
                existingTransaction.type !== params.type)
                throw new Error("Wallet idempotency conflict");
            return existingTransaction;
        }
        const wallet = await this.getOrCreateWallet({
            ownerId,
            ownerRole: params.ownerRole,
            session: params.session,
        });
        const balanceBefore = this.round(wallet.availableBalance);
        const balanceAfter = this.round(balanceBefore + amount);
        wallet.availableBalance = balanceAfter;
        wallet.lifetimeCredits = this.round(wallet.lifetimeCredits + amount);
        await wallet.save({ session: params.session });
        const bookingId = params.bookingId
            ? this.normalizedObjectId(params.bookingId, "booking ID")
            : undefined;
        const familyResearchRequestId = params.familyResearchRequestId
            ? this.normalizedObjectId(params.familyResearchRequestId, "family research request ID")
            : undefined;
        const createdBy = params.createdBy
            ? this.normalizedObjectId(params.createdBy, "created by")
            : undefined;
        const [transaction] = await WalletTransaction.create([
            {
                walletId: wallet._id,
                ownerId,
                ownerRole: params.ownerRole,
                type: params.type,
                direction: "CREDIT",
                amount,
                balanceBefore,
                balanceAfter,
                ...(bookingId ? { bookingId } : {}),
                ...(familyResearchRequestId ? { familyResearchRequestId } : {}),
                idempotencyKey: params.idempotencyKey.trim(),
                ...(params.reference ? { reference: params.reference.trim() } : {}),
                ...(params.description ? { description: params.description.trim() } : {}),
                ...(createdBy ? { createdBy } : {}),
            },
        ], { session: params.session });
        if (!transaction) {
            throw new Error("Failed to create wallet transaction");
        }
        await OutboxService.createEvent({
            eventId: `WALLET.CREDITED:${transaction._id.toString()}`,
            eventType: DOMAIN_EVENTS.WALLET_CREDITED,
            aggregateType: "WALLET",
            aggregateId: wallet._id.toString(),
            payload: {
                walletId: wallet._id.toString(),
                transactionId: transaction._id.toString(),
                ownerId: ownerId.toString(),
                ownerRole: params.ownerRole,
                amount,
                transactionType: params.type,
                balanceAfter,
            },
            session: params.session,
        });
        await AuditLogService.record({
            ...(createdBy
                ? { actorId: createdBy.toString(), actorRole: "ADMIN" }
                : { actorRole: "SYSTEM" }),
            action: `finance.wallet.credit.${params.type.toLowerCase()}`,
            resourceType: "wallet_transaction",
            resourceId: transaction._id.toString(),
            outcome: "SUCCESS",
        }, params.session);
        return transaction;
    }
    // Reserve money for withdrawal. No ledger transaction is created because money has not left the wallet yet. availableBalance decreases reservedBalance increases
    static async reservedForWithdrawal(params) {
        const amount = this.validateAmount(params.amount);
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        this.validateOwnerRole(params.ownerRole);
        const wallet = await this.getOrCreateWallet({
            ownerId,
            ownerRole: params.ownerRole,
            session: params.session,
        });
        // Atomic balance check.
        // Important: Do not simply read balance and then save. Two simultaneous withdrawal requests could otherwise reserve the same money.
        const updatedWallet = await Wallet.findOneAndUpdate({
            _id: wallet._id,
            ownerId,
            ownerRole: params.ownerRole,
            isActive: true,
            availableBalance: { $gte: amount },
        }, {
            $inc: { availableBalance: -amount, reservedBalance: amount },
        }, { new: true, runValidators: true, session: params.session });
        if (!updatedWallet) {
            throw new Error("Insufficient available wallet balance");
        }
        return updatedWallet;
    }
    // Release reserved withdrawal money. Used when withdrawal becomes: REJECTED, CANCELLED. reservedBalance decreases, availableBalance increases
    static async releaseWithdrawalReservation(params) {
        const amount = this.validateAmount(params.amount);
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        this.validateOwnerRole(params.ownerRole);
        const updatedWallet = await Wallet.findOneAndUpdate({
            ownerId,
            ownerRole: params.ownerRole,
            isActive: true,
            reservedBalance: { $gte: amount },
        }, {
            $inc: {
                availableBalance: amount,
                reservedBalance: -amount,
            },
        }, {
            new: true,
            runValidators: true,
            session: params.session,
        });
        if (!updatedWallet) {
            throw new Error("Wallet reservation not found or insufficient reserver balance");
        }
        return updatedWallet;
    }
    // Finalize withdrawal after admin has actually paid. reservedBalance decreases. availableBalance DOES NOT change becuase the money was already removed from available balance when withdrawal was requested. LifetimeDebits increases.
    static async completeWithdrawal(params) {
        const amount = this.validateAmount(params.amount);
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        const withdrawalRequestId = this.normalizedObjectId(params.withdrawalRequestId, "withdrawal request ID");
        this.validateOwnerRole(params.ownerRole);
        if (!params.idempotencyKey?.trim()) {
            throw new Error("Wallet idempotency key is required");
        }
        const existingTransaction = await WalletTransaction.findOne({
            idempotencyKey: params.idempotencyKey.trim(),
        }).session(params.session);
        if (existingTransaction) {
            if (String(existingTransaction.ownerId) !== String(ownerId) ||
                existingTransaction.ownerRole !== params.ownerRole ||
                existingTransaction.amount !== amount ||
                existingTransaction.type !== "WITHDRAWAL" ||
                existingTransaction.direction !== "DEBIT" ||
                String(existingTransaction.withdrawalRequestId) !== String(withdrawalRequestId))
                throw new Error("Withdrawal ledger idempotency conflict");
            return existingTransaction;
        }
        const wallet = await Wallet.findOneAndUpdate({
            ownerId,
            ownerRole: params.ownerRole,
            isActive: true,
            reservedBalance: { $gte: amount },
        }, {
            $inc: {
                reservedBalance: -amount,
                lifetimeDebits: amount,
            },
        }, { new: false, runValidators: true, session: params.session });
        if (!wallet) {
            throw new Error("Insufficient reserved wallet balance");
        }
        // At this point availableBalance was already reduced when withdrawal was requested. Therefore the effective wallet balance before and after the actual bank payout remains availableBalance.
        const balanceBefore = this.round(wallet.availableBalance);
        const balanceAfter = balanceBefore;
        const createdBy = this.normalizedObjectId(params.createdBy, "created by");
        const [transaction] = await WalletTransaction.create([
            {
                walletId: wallet._id,
                ownerId,
                ownerRole: params.ownerRole,
                type: "WITHDRAWAL",
                direction: "DEBIT",
                amount,
                balanceBefore,
                balanceAfter,
                withdrawalRequestId,
                idempotencyKey: params.idempotencyKey.trim(),
                ...(params.reference ? { reference: params.reference.trim() } : {}),
                ...(params.description ? { description: params.description.trim() } : {}),
                ...(createdBy ? { createdBy } : {}),
            },
        ], { session: params.session });
        if (!transaction) {
            throw new Error("Failed to create withdrawal wallet transaction");
        }
        await OutboxService.createEvent({
            eventId: `WALLET.DEBITED:${transaction._id.toString()}`,
            eventType: DOMAIN_EVENTS.WALLET_DEBITED,
            aggregateType: "WALLET",
            aggregateId: wallet._id.toString(),
            payload: {
                walletId: wallet._id.toString(),
                transactionId: transaction._id.toString(),
                ownerId: ownerId.toString(),
                ownerRole: params.ownerRole,
                amount,
                transactionType: "WITHDRAWAL",
                withdrawalRequestId: withdrawalRequestId.toString(),
            },
            session: params.session,
        });
        await AuditLogService.record({
            actorRole: "ADMIN",
            actorId: createdBy.toString(),
            action: "finance.wallet.withdrawal_debit",
            resourceType: "wallet_transaction",
            resourceId: transaction._id.toString(),
            outcome: "SUCCESS",
        }, params.session);
        return transaction;
    }
    // ADMIN DEBIT. Used only for controlled admin adjustments. This removes money directly from availableBalance.
    static async adminDebit(params) {
        const amount = this.validateAmount(params.amount);
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        const createdBy = this.normalizedObjectId(params.createdBy, "created by");
        this.validateOwnerRole(params.ownerRole);
        if (!params.idempotencyKey?.trim()) {
            throw new Error("Wallet idempotency key is required");
        }
        if (!params.description?.trim()) {
            throw new Error("Admin debit reason is required");
        }
        const existringTransaction = await WalletTransaction.findOne({
            idempotencyKey: params.idempotencyKey.trim(),
        }).session(params.session);
        if (existringTransaction) {
            return existringTransaction;
        }
        const wallet = await Wallet.findOneAndUpdate({
            ownerId,
            ownerRole: params.ownerRole,
            isActive: true,
            availableBalance: { $gte: amount },
        }, {
            $inc: {
                availableBalance: -amount,
                lifetimeDebits: amount,
            },
        }, {
            new: false,
            runValidators: true,
            session: params.session,
        });
        if (!wallet) {
            throw new Error("Insufficient available wallet balance");
        }
        const balanceBefore = this.round(wallet.availableBalance);
        const balanceAfter = this.round(balanceBefore - amount);
        const [transaction] = await WalletTransaction.create([
            {
                walletId: wallet._id,
                ownerId,
                ownerRole: params.ownerRole,
                type: "ADMIN_DEBIT",
                direction: "DEBIT",
                amount,
                balanceBefore,
                balanceAfter,
                idempotencyKey: params.idempotencyKey.trim(),
                ...(params.reference ? { reference: params.reference.trim() } : {}),
                description: params.description.trim(),
                createdBy,
            },
        ], { session: params.session });
        if (!transaction) {
            throw new Error("Failed to create admin debit transaction");
        }
        await OutboxService.createEvent({
            eventId: `WALLET.DEBITED:${transaction._id.toString()}`,
            eventType: DOMAIN_EVENTS.WALLET_DEBITED,
            aggregateType: "WALLET",
            aggregateId: wallet._id.toString(),
            payload: {
                walletId: wallet._id.toString(),
                transactionId: transaction._id.toString(),
                ownerId: ownerId.toString(),
                ownerRole: params.ownerRole,
                amount,
                transactionType: "ADMIN_DEBIT",
                balanceAfter,
            },
            session: params.session,
        });
        await AuditLogService.record({
            actorRole: "ADMIN",
            actorId: createdBy.toString(),
            action: "finance.wallet.admin_debit",
            resourceType: "wallet_transaction",
            resourceId: transaction._id.toString(),
            outcome: "SUCCESS",
        }, params.session);
        return transaction;
    }
    static async reverseCoordinatorEarning(params) {
        const amount = this.validateAmount(params.amount);
        const ownerId = this.normalizedObjectId(params.ownerId, "owner ID");
        const createdBy = this.normalizedObjectId(params.createdBy, "created by");
        if (params.ownerRole !== Role.COORDINATOR)
            throw new Error("Invalid reversal owner");
        if (!params.idempotencyKey?.trim()) {
            throw new Error("Wallet idempotency key is required");
        }
        if (!params.description?.trim()) {
            throw new Error("Admin debit reason is required");
        }
        const existringTransaction = await WalletTransaction.findOne({
            idempotencyKey: params.idempotencyKey.trim(),
        }).session(params.session);
        if (existringTransaction) {
            if (existringTransaction.type !== "COORDINATOR_EARNING_REVERSAL" ||
                existringTransaction.direction !== "DEBIT" ||
                String(existringTransaction.ownerId) !== String(ownerId) ||
                String(existringTransaction.bookingId) !== String(params.bookingId) ||
                existringTransaction.amount !== amount)
                throw new Error("Reversal idempotency conflict");
            return existringTransaction;
        }
        const wallet = await Wallet.findOneAndUpdate({
            ownerId,
            ownerRole: params.ownerRole,
            isActive: true,
            availableBalance: { $gte: amount },
        }, {
            $inc: {
                availableBalance: -amount,
                lifetimeDebits: amount,
            },
        }, {
            new: false,
            runValidators: true,
            session: params.session,
        });
        if (!wallet) {
            return null;
        }
        const balanceBefore = this.round(wallet.availableBalance);
        const balanceAfter = this.round(balanceBefore - amount);
        const [transaction] = await WalletTransaction.create([
            {
                walletId: wallet._id,
                ownerId,
                ownerRole: params.ownerRole,
                type: "COORDINATOR_EARNING_REVERSAL",
                bookingId: params.bookingId,
                direction: "DEBIT",
                amount,
                balanceBefore,
                balanceAfter,
                idempotencyKey: params.idempotencyKey.trim(),
                ...(params.reference ? { reference: params.reference.trim() } : {}),
                description: params.description.trim(),
                createdBy,
            },
        ], { session: params.session });
        if (!transaction) {
            throw new Error("Failed to create admin debit transaction");
        }
        await OutboxService.createEvent({
            eventId: `WALLET.DEBITED:${transaction._id.toString()}`,
            eventType: DOMAIN_EVENTS.WALLET_DEBITED,
            aggregateType: "WALLET",
            aggregateId: wallet._id.toString(),
            payload: {
                walletId: wallet._id.toString(),
                transactionId: transaction._id.toString(),
                ownerId: ownerId.toString(),
                ownerRole: params.ownerRole,
                amount,
                transactionType: "COORDINATOR_EARNING_REVERSAL",
                balanceAfter,
            },
            session: params.session,
        });
        await AuditLogService.record({
            actorRole: "ADMIN",
            actorId: createdBy.toString(),
            action: "finance.wallet.earning_reversal",
            resourceType: "wallet_transaction",
            resourceId: transaction._id.toString(),
            outcome: "SUCCESS",
        }, params.session);
        return transaction;
    }
    // Convenience wrapper for booking refund
    static async creditBookingRefund(params) {
        const bookingId = this.normalizedObjectId(params.bookingId, "booking ID");
        const refundId = params.refundId.trim();
        if (!refundId) {
            throw new Error("Refund ID is required");
        }
        return this.credit({
            ownerId: params.userId,
            ownerRole: Role.USER,
            amount: params.amount,
            type: "BOOKING_REFUND",
            bookingId,
            idempotencyKey: `BOOKING_REFUND:${bookingId.toString()}:${refundId}`,
            reference: refundId,
            description: params.reason?.trim()
                ? `Booking refund ${params.reason.trim()}`
                : "Booking refund",
            ...(params.createdBy ? { createdBy: params.createdBy } : {}),
            session: params.session,
        });
    }
    // Convenience wrapper for family research refund One full refund per research request.
    static async creditFamilyResearchRefund(params) {
        const researchRequestId = this.normalizedObjectId(params.researchRequestId, "family research request ID");
        const refundId = params.refundId.trim();
        if (!refundId) {
            throw new Error("Refund ID is required");
        }
        const description = params.reason?.trim()
            ? `Family research refund: ${params.reason.trim()}`
            : "Family research refund";
        const transaction = await this.credit({
            ownerId: params.userId,
            ownerRole: Role.USER,
            amount: params.amount,
            type: "FAMILY_RESEARCH_REFUND",
            familyResearchRequestId: researchRequestId,
            idempotencyKey: `FAMILY_RESEARCH_REFUND:${researchRequestId.toString()}`,
            reference: refundId,
            description: description.slice(0, 500),
            createdBy: params.createdBy,
            session: params.session,
        });
        // Verify the returned transaction, including when the existing credit method returns an idempotent transaction.
        const userId = this.normalizedObjectId(params.userId, "user ID");
        if (!transaction.ownerId.equals(userId) ||
            transaction.ownerRole !== Role.USER ||
            transaction.type !== "FAMILY_RESEARCH_REFUND" ||
            transaction.direction !== "CREDIT" ||
            transaction.amount !== this.validateAmount(params.amount) ||
            !transaction.familyResearchRequestId?.equals(researchRequestId) ||
            transaction.reference !== refundId) {
            throw new Error("Existing wallet refund transaction does not match the research request");
        }
        return transaction;
    }
    // Convenience wrapper for coordinator earning. One coordinator earning per completed booking.
    static async creditCoordinatorEarning(params) {
        const bookingId = this.normalizedObjectId(params.bookingId, "booking ID");
        return this.credit({
            ownerId: params.coordinatorId,
            ownerRole: Role.COORDINATOR,
            amount: params.amount,
            type: "COORDINATOR_EARNING",
            bookingId,
            idempotencyKey: `COORDINATOR_EARNING:${bookingId.toString()}`,
            reference: bookingId.toString(),
            description: "Coordinator earning for completed booking",
            session: params.session,
        });
    }
    // Get My Wallet
    // USER / COORDINATOR = Read only method. If the wallet does not exist yet, return a zero-balance representation instead of creating a wallet.
    static async getMyWallet(ownerId, ownerRole) {
        this.validateOwnerRole(ownerRole);
        const ownerObjectId = this.normalizedObjectId(ownerId, "owner ID");
        const wallet = await Wallet.findOne({ ownerId: ownerObjectId, ownerRole })
            .select([
            "_id",
            "ownerId",
            "ownerRole",
            "availableBalance",
            "reservedBalance",
            "lifetimeCredits",
            "lifetimeDebits",
            "currency",
            "isActive",
            "createdAt",
            "updatedAt",
        ].join(" "))
            .lean();
        // A wallet doesnot have to exist until user's first financial operation. Do not create a wallet just because the user opened the wallet screen.
        if (!wallet) {
            return {
                ownerId: ownerObjectId,
                ownerRole,
                availableBalance: 0,
                reservedBalance: 0,
                lifetimeCredits: 0,
                lifetimeDebits: 0,
                currency: "INR",
                isActive: true,
            };
        }
        return wallet;
    }
    // Get My- wallet transactions
    // USER / COORDINATOR. Supports: pagination, transaction type filter, direction filter, ascending/descending date order
    static async getMyTransactions(ownerId, ownerRole, options = {}) {
        this.validateOwnerRole(ownerRole);
        const ownerObjectId = this.normalizedObjectId(ownerId, "owner ID");
        const page = Number.isInteger(options.page) && Number(options.page) > 0 ? Number(options.page) : 1;
        const limit = Number.isInteger(options.limit) && Number(options.limit) > 0
            ? Math.min(Number(options.limit), 100)
            : 20;
        const allowedTypes = [
            "BOOKING_REFUND",
            "FAMILY_RESEARCH_REFUND",
            "COORDINATOR_EARNING",
            "COORDINATOR_EARNING_REVERSAL",
            "WITHDRAWAL",
            "WITHDRAWAL_REVERSAL",
            "ADMIN_CREDIT",
            "ADMIN_DEBIT",
        ];
        const allowedDirections = ["CREDIT", "DEBIT"];
        const filter = { ownerId: ownerObjectId, ownerRole };
        if (options.type) {
            if (!allowedTypes.includes(options.type)) {
                throw new Error("Invalid wallet transaction type");
            }
            filter.type = options.type;
        }
        if (options.direction) {
            if (!allowedDirections.includes(options.direction)) {
                throw new Error("Invalid wallet transaction direction");
            }
            filter.direction = options.direction;
        }
        const normalizedSearchTerm = options.searchTerm?.trim() ?? "";
        if (normalizedSearchTerm.length > 100) {
            throw new Error("Search term cannot exceed 100 characters");
        }
        if (normalizedSearchTerm) {
            const regex = new RegExp(escapeRegex(normalizedSearchTerm), "i");
            const enumRegex = new RegExp(escapeRegex(normalizedSearchTerm.replace(/\s+/g, "_")), "i");
            const searchConditions = [
                {
                    reference: regex,
                },
                {
                    description: regex,
                },
                {
                    type: enumRegex,
                },
                {
                    direction: enumRegex,
                },
            ];
            // Exact transaction and related document IDs.
            if (/^[a-fA-F0-9]{24}$/.test(normalizedSearchTerm)) {
                const objectId = new Types.ObjectId(normalizedSearchTerm);
                searchConditions.push({
                    _id: objectId,
                }, {
                    bookingId: objectId,
                }, {
                    withdrawalRequestId: objectId,
                }, {
                    familyResearchRequestId: objectId,
                });
            }
            // Exact transaction amount search.
            if (/^\d+(?:\.\d{1,2})?$/.test(normalizedSearchTerm)) {
                const amount = Number(normalizedSearchTerm);
                if (Number.isFinite(amount) && amount > 0) {
                    searchConditions.push({
                        amount,
                    });
                }
            }
            // Search booking references only among bookings
            // already associated with this user's transactions.
            const ownedBookingIds = await WalletTransaction.distinct("bookingId", {
                ownerId: ownerObjectId,
                ownerRole,
                bookingId: {
                    $type: "objectId",
                },
            });
            if (ownedBookingIds.length > 0) {
                const matchingBookings = await Booking.find({
                    _id: {
                        $in: ownedBookingIds,
                    },
                    isDeleted: false,
                    bookingReference: regex,
                })
                    .select("_id")
                    .lean();
                if (matchingBookings.length > 0) {
                    searchConditions.push({
                        bookingId: {
                            $in: matchingBookings.map((booking) => booking._id),
                        },
                    });
                }
            }
            filter.$and = [
                {
                    $or: searchConditions,
                },
            ];
        }
        const sortOrder = options.sortOrder === "asc" ? 1 : -1;
        const [transactions, total] = await Promise.all([
            WalletTransaction.find(filter)
                .select("-idempotencyKey")
                .sort({
                createdAt: sortOrder,
                _id: sortOrder,
            })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            WalletTransaction.countDocuments(filter),
        ]);
        // Collect booking IDs only from transactions that actually belong to a booking.
        const bookingIds = [
            ...new Set(transactions
                .map((transaction) => transaction.bookingId?.toString())
                .filter((bookingId) => Boolean(bookingId))),
        ];
        // Batch query bookings. We only need entries because serviceSnapshot/packageSnapshot are stored inside booking entries.
        const bookings = bookingIds.length > 0
            ? await Booking.find({
                _id: { $in: bookingIds.map((bookingId) => new Types.ObjectId(bookingId)) },
                isDeleted: false,
            })
                .select(["_id", "bookingReference", "entries"].join(" "))
                .lean()
            : [];
        const bookingMap = new Map(bookings.map((booking) => [booking._id.toString(), booking]));
        // Create lightweight booking information for wallet UI.
        const data = transactions.map((transaction) => {
            const booking = transaction.bookingId
                ? bookingMap.get(transaction.bookingId.toString())
                : undefined;
            if (!booking) {
                return { ...transaction, bookingSnapshot: null };
            }
            const entry = booking.entries?.[0];
            // Direct service booking
            if (entry?.entryType === "SERVICE" && entry.serviceConfiguration) {
                return {
                    ...transaction,
                    bookingSnapshot: {
                        bookingId: booking._id,
                        bookingReference: booking.bookingReference,
                        entryType: "SERVICE",
                        serviceId: entry.serviceConfiguration.serviceId,
                        serviceSnapshot: entry.serviceConfiguration.serviceSnapshot ?? null,
                        packageId: null,
                        packageSnapshot: null,
                    },
                };
            }
            // Package booking
            if (entry?.entryType === "PACKAGE" && entry.packageConfiguration) {
                return {
                    ...transaction,
                    bookingSnapshot: {
                        bookingId: booking._id,
                        bookingReference: booking.bookingReference,
                        entryType: "PACKAGE",
                        packageId: entry.packageConfiguration.packageId,
                        packageSnapshot: entry.packageConfiguration.packageSnapshot ?? null,
                        serviceId: null,
                        serviceSnapshot: null,
                    },
                };
            }
            // Legacy / malformed booking
            return {
                ...transaction,
                bookingSnapshot: {
                    bookingId: booking._id,
                    bookingReference: booking.bookingReference,
                    entryType: null,
                    serviceId: null,
                    serviceSnapshot: null,
                    packageId: null,
                    packageSnapshot: null,
                },
            };
        });
        return {
            data,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }
}
//# sourceMappingURL=wallet.service.js.map