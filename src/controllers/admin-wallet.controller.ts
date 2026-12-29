import type { Request, Response } from "express";
import { Types } from "mongoose";
import { Wallet } from "../models/wallet.model.js";
import { WalletTransaction } from "../models/wallet-transaction.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { User } from "../models/user.model.js";
import { Booking } from "../models/booking.model.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { escapeCsv } from "../utils/csv.js";

const ownerFields = "fullName userReference role";
const pagination = (req: Request) => ({ page: Number(req.query.page || 1), limit: Number(req.query.limit || 17) });
const failure = (res: Response, error: unknown) => { console.error("Admin wallet read failed", error); return res.status(500).json({ success: false, message: "Unable to load wallet records" }); };

const readSearchTerm = (
  req: Request
): string =>
  typeof req.query.searchTerm === "string"
    ? req.query.searchTerm.trim()
    : "";

const makeSearchRegex = (
  term: string
): RegExp =>
  new RegExp(
    escapeRegex(term),
    "i"
  );

const isExactObjectId = (
  term: string
): boolean =>
  /^[a-fA-F0-9]{24}$/.test(term);

const findMatchingOwnerIds = async (
  regex: RegExp
) => {
  const owners = await User.find({
    $or: [
      { fullName: regex },
      { userReference: regex },
    ],
  })
    .select("_id")
    .lean();

  return owners.map(owner => owner._id);
};

const findMatchingBookingIds = async (
  regex: RegExp
) => {
  const bookings = await Booking.find({
    bookingReference: regex,
  })
    .select("_id")
    .lean();

  return bookings.map(
    booking => booking._id
  );
};

const buildTransactionSearch = async (
  term: string,
  includeOwnerSearch = false
): Promise<Record<string, unknown>[]> => {
  const regex = makeSearchRegex(term);

  const enumRegex = makeSearchRegex(
    term.replace(/\s+/g, "_")
  );

  const bookingIds =
    await findMatchingBookingIds(regex);

  const clauses:
    Record<string, unknown>[] = [
      { reference: regex },

      { description: regex },

      { type: enumRegex },

      { direction: enumRegex },

      {
        bookingId: {
          $in: bookingIds,
        },
      },
    ];

  if (includeOwnerSearch) {
    const ownerIds =
      await findMatchingOwnerIds(regex);

    clauses.push(
      {
        ownerId: {
          $in: ownerIds,
        },
      },
      {
        ownerRole: regex,
      }
    );
  }

  if (isExactObjectId(term)) {
    const objectId =
      new Types.ObjectId(term);

    const idFields = [
      "_id",
      "bookingId",
      "withdrawalRequestId",
      "familyResearchRequestId",
    ];

    if (includeOwnerSearch) {
      idFields.push(
        "walletId",
        "ownerId"
      );
    }

    for (const field of idFields) {
      clauses.push({
        [field]: objectId,
      });
    }
  }

  return clauses;
};

export async function listAdminWallets(
  req: Request,
  res: Response
) {
  try {
    const {
      page,
      limit,
    } = pagination(req);

    const filter:
      Record<string, unknown> = {};

    if (req.query.ownerRole) {
      filter.ownerRole =
        req.query.ownerRole;
    }

    if (req.query.isActive !== undefined) {
      filter.isActive =
        req.query.isActive === "true";
    }

    const term = readSearchTerm(req);

    if (term) {
      const regex = makeSearchRegex(term);

      const ownerIds =
        await findMatchingOwnerIds(regex);

      const clauses:
        Record<string, unknown>[] = [
          {
            ownerId: {
              $in: ownerIds,
            },
          },

          {
            ownerRole: regex,
          },
        ];

      if (isExactObjectId(term)) {
        const objectId =
          new Types.ObjectId(term);

        clauses.push(
          { _id: objectId },
          { ownerId: objectId }
        );
      }

      filter.$or = clauses;
    }

    const [data, total] =
      await Promise.all([
        Wallet.find(filter)
          .populate(
            "ownerId",
            ownerFields
          )
          .sort({
            createdAt: -1,
            _id: -1,
          })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),

        Wallet.countDocuments(filter),
      ]);

    return res.json({
      success: true,

      data,

      total,

      currentPage: page,

      totalPages: Math.max(
        1,
        Math.ceil(total / limit)
      ),
    });

  } catch (error) {
    return failure(res, error);
  }
}

export async function exportAdminWalletsCsv(
  req: Request,
  res: Response
) {
  try {
    const { walletIds } = req.body as {
      walletIds: string[];
    };

    if (
      !Array.isArray(walletIds) ||
      walletIds.length === 0 ||
      walletIds.length > 1000
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Between 1 and 1000 wallet IDs are required",
      });
    }

    if (
      walletIds.some(
        id =>
          typeof id !== "string" ||
          !/^[a-fA-F0-9]{24}$/.test(id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid wallet ID",
      });
    }

    const uniqueWalletIds = [
      ...new Set(
        walletIds.map(
          id => id.toLowerCase()
        )
      ),
    ];

    const wallets = await Wallet.find({
      _id: {
        $in: uniqueWalletIds.map(
          id => new Types.ObjectId(id)
        ),
      },
    })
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
      ].join(" "))
      .populate<{
        ownerId: {
          fullName?: string;
        } | null;
      }>({
        path: "ownerId",
        select: "fullName",
      })
      .maxTimeMS(15000)
      .lean();

    if (
      wallets.length !==
      uniqueWalletIds.length
    ) {
      return res.status(404).json({
        success: false,
        message:
          "One or more wallets are unavailable for export",
      });
    }

    const walletMap = new Map(
      wallets.map(wallet => [
        wallet._id.toString(),
        wallet,
      ])
    );

    const numericValue = (
      value: unknown
    ): number | null => {
      return typeof value === "number" &&
        Number.isFinite(value)
        ? value
        : null;
    };

    const headers = [
      "walletId",
      "owner",
      "role",
      "available",
      "reserved",
      "credits",
      "debits",
      "currency",
      "status",
    ];

    const rows = uniqueWalletIds.map(id => {
      const wallet = walletMap.get(id)!;

      return [
        wallet._id.toString(),

        wallet.ownerId?.fullName,

        wallet.ownerRole,

        numericValue(
          wallet.availableBalance
        ),

        numericValue(
          wallet.reservedBalance
        ),

        numericValue(
          wallet.lifetimeCredits
        ),

        numericValue(
          wallet.lifetimeDebits
        ),

        wallet.currency,

        wallet.isActive
          ? "Active"
          : "Inactive",
      ]
        .map(escapeCsv)
        .join(",");
    });

    const csv = [
      headers.map(escapeCsv).join(","),
      ...rows,
    ].join("\r\n");

    const date =
      new Date().toISOString().slice(0, 10);

    res.setHeader(
      "Content-Type",
      "text/csv; charset=utf-8"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="wallets-${date}.csv"`
    );

    res.setHeader(
      "Cache-Control",
      "private, no-store"
    );

    res.setHeader(
      "X-Content-Type-Options",
      "nosniff"
    );

    res.setHeader(
      "X-Export-Count",
      String(rows.length)
    );

    return res
      .status(200)
      .send("\uFEFF" + csv);

  } catch (error) {
    console.error(
      "Admin wallet export failed",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to export wallet records",
    });
  }
}

export async function getAdminWallet(req: Request, res: Response) {
  try {
    const data = await Wallet.findById(req.params.walletId).populate("ownerId", ownerFields).lean();
    if (!data) return res.status(404).json({ success: false, message: "Wallet not found" });
    return res.json({ success: true, data });
  } catch (error) { return failure(res, error); }
}

export async function getAdminWalletHistory(
  req: Request,
  res: Response
) {
  try {
    const wallet = await Wallet.findById(
      req.params.walletId
    )
      .select("_id")
      .lean();

    if (!wallet) {
      return res.status(404).json({
        success: false,
        message: "Wallet not found",
      });
    }

    const {
      page,
      limit,
    } = pagination(req);

    const skip = (page - 1) * limit;

    // Mandatory wallet scope.
    const filter:
      Record<string, unknown> = {
      walletId: wallet._id,
    };

    const withdrawals =
      req.params.history === "withdrawals";

    const term = readSearchTerm(req);

    if (term) {
      if (withdrawals) {
        const regex =
          makeSearchRegex(term);

        const clauses:
          Record<string, unknown>[] = [
            { status: regex },

            {
              paymentReference: regex,
            },
          ];

        if (isExactObjectId(term)) {
          clauses.push({
            _id: new Types.ObjectId(term),
          });
        }

        filter.$or = clauses;

      } else {
        filter.$or =
          await buildTransactionSearch(
            term,
            false
          );
      }
    }

    const [data, total] = withdrawals
      ? await Promise.all([
        WithdrawalRequest.find(filter)
          .select(
            "_id amount status requestedAt " +
            "paidAt paymentReference createdAt"
          )
          .sort({
            createdAt: -1,
            _id: -1,
          })
          .skip(skip)
          .limit(limit)
          .lean(),

        WithdrawalRequest.countDocuments(
          filter
        ),
      ])
      : await Promise.all([
        WalletTransaction.find(filter)
          .select(
            "_id type direction amount " +
            "balanceBefore balanceAfter " +
            "bookingId withdrawalRequestId " +
            "familyResearchRequestId reference " +
            "description createdAt"
          )
          .populate(
            "bookingId",
            "bookingReference"
          )
          .sort({
            createdAt: -1,
            _id: -1,
          })
          .skip(skip)
          .limit(limit)
          .lean(),

        WalletTransaction.countDocuments(
          filter
        ),
      ]);

    return res.json({
      success: true,

      data,

      total,

      currentPage: page,

      totalPages: Math.max(
        1,
        Math.ceil(total / limit)
      ),
    });

  } catch (error) {
    return failure(res, error);
  }
}

const ledgerFields = "_id walletId ownerId ownerRole type direction amount balanceBefore balanceAfter bookingId withdrawalRequestId familyResearchRequestId reference description createdBy createdAt";

export async function listAdminTransactions(
  req: Request,
  res: Response
) {
  try {
    const {
      page,
      limit,
    } = pagination(req);

    const filter:
      Record<string, unknown> = {};

    for (const key of [
      "ownerRole",
      "type",
      "direction",
    ]) {
      if (
        typeof req.query[key] === "string"
      ) {
        filter[key] = req.query[key];
      }
    }

    const term = readSearchTerm(req);

    if (term) {
      filter.$or =
        await buildTransactionSearch(
          term,
          true
        );
    }

    const [data, total] =
      await Promise.all([
        WalletTransaction.find(filter)
          .select(ledgerFields)
          .populate(
            "ownerId",
            ownerFields
          )
          .sort({
            createdAt: -1,
            _id: -1,
          })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),

        WalletTransaction.countDocuments(
          filter
        ),
      ]);

    return res.json({
      success: true,

      data,

      total,

      currentPage: page,

      totalPages: Math.max(
        1,
        Math.ceil(total / limit)
      ),
    });

  } catch (error) {
    return failure(res, error);
  }
}

export async function exportAdminTransactionsCsv(
  req: Request,
  res: Response
) {
  try {
    const transactionIds =
      req.body?.transactionIds;

    if (
      !Array.isArray(transactionIds) ||
      transactionIds.length === 0 ||
      transactionIds.length > 1000
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Between 1 and 1000 transaction IDs are required",
      });
    }

    if (
      transactionIds.some(
        id =>
          typeof id !== "string" ||
          !/^[a-fA-F0-9]{24}$/.test(id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction ID",
      });
    }

    const uniqueTransactionIds = [
      ...new Set<string>(
        transactionIds.map(
          (id: string) => id.toLowerCase()
        )
      ),
    ];

    const transactions =
      await WalletTransaction.find({
        _id: {
          $in: uniqueTransactionIds.map(
            id => new Types.ObjectId(id)
          ),
        },
      })
        .select([
          "_id",
          "ownerId",
          "ownerRole",
          "type",
          "direction",
          "amount",
          "balanceBefore",
          "balanceAfter",
          "reference",
          "createdAt",
        ].join(" "))
        .populate<{
          ownerId: {
            fullName?: string;
          } | null;
        }>({
          path: "ownerId",
          select: "fullName",
        })
        .maxTimeMS(15000)
        .lean();

    if (
      transactions.length !==
      uniqueTransactionIds.length
    ) {
      return res.status(404).json({
        success: false,
        message:
          "One or more transactions are unavailable for export",
      });
    }

    const transactionMap = new Map(
      transactions.map(transaction => [
        transaction._id.toString(),
        transaction,
      ])
    );

    const numericValue = (
      value: unknown
    ): number | null => {
      return typeof value === "number" &&
        Number.isFinite(value)
        ? value
        : null;
    };

    const headers = [
      "id",
      "owner",
      "role",
      "type",
      "direction",
      "amount",
      "before",
      "after",
      "reference",
      "createdAt",
    ];

    const rows = uniqueTransactionIds.map(id => {
      const transaction =
        transactionMap.get(id)!;

      return [
        transaction._id.toString(),

        transaction.ownerId?.fullName,

        transaction.ownerRole,

        transaction.type,

        transaction.direction,

        numericValue(
          transaction.amount
        ),

        numericValue(
          transaction.balanceBefore
        ),

        numericValue(
          transaction.balanceAfter
        ),

        transaction.reference,

        transaction.createdAt,
      ]
        .map(escapeCsv)
        .join(",");
    });

    const csv = [
      headers.map(escapeCsv).join(","),
      ...rows,
    ].join("\r\n");

    const date =
      new Date().toISOString().slice(0, 10);

    res.setHeader(
      "Content-Type",
      "text/csv; charset=utf-8"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="wallet-transactions-${date}.csv"`
    );

    res.setHeader(
      "Cache-Control",
      "private, no-store"
    );

    res.setHeader(
      "X-Content-Type-Options",
      "nosniff"
    );

    res.setHeader(
      "X-Export-Count",
      String(rows.length)
    );

    return res
      .status(200)
      .send("\uFEFF" + csv);

  } catch (error) {
    console.error(
      "Admin wallet transaction export failed",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to export wallet transactions",
    });
  }
}

export async function getAdminTransaction(req: Request, res: Response) {
  try {
    const data = await WalletTransaction.findById(req.params.transactionId).select(ledgerFields).populate("ownerId", ownerFields).lean();
    if (!data) return res.status(404).json({ success: false, message: "Transaction not found" });
    return res.json({ success: true, data });
  } catch (error) { return failure(res, error); }
}
