import type { Request, Response } from "express"
import { Role } from "../types/rbac.js"
import { WithdrawalService } from "../services/withdrawal.service.js"
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { escapeCsv } from "../utils/csv.js";
import { Types } from "mongoose";

export const WITHDRAWAL_EXPORT_COLUMNS = [
    "requestedBy",
    "ownerRole",
    "withdrawalId",
    "amount",
    "status",
    "createdAt",
] as const;

type WithdrawalExportColumn =
    typeof WITHDRAWAL_EXPORT_COLUMNS[number];

const getErrorStatus = (message: string) => {
    if (message.includes("not found")) {
        return 404
    }

    if (message.includes("Insufficient")) {
        return 400
    }

    if (message.includes("cannot be") || message.includes("current status")) {
        return 409
    }

    if (message.includes("verified") || message.includes("inactive")) {
        return 403
    }

    return 400;
}

const parsePositiveInteger = (value: unknown, fallback: number, maximum?: number) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1) {
        return fallback;
    }

    return maximum ? Math.min(parsed, maximum) : parsed
}

export const createWithdrawal = async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        const role = req.user?.role;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user not found"
            })
        }

        if (role !== Role.USER && role !== Role.COORDINATOR) {
            return res.status(403).json({
                success: false,
                message: "Withdrawal is only available for USER or COORDINATOR"
            })
        }

        const data = await WithdrawalService.createWithdrawal({ ownerId: userId, ownerRole: role, amount: Number(req.body.amount) })
        return res.status(201).json({
            success: true,
            message: "Withdrawal request created successfully"
        })
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to create withdrawal request"
        })
    }
}

export const getMyWithdrawals = async (req: Request, res: Response) => {
    try {
        const userId = req.user?.userId;
        const role = req.user?.role;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user not found"
            })
        }

        if (role !== Role.USER && role !== Role.COORDINATOR) {
            return res.status(403).json({
                success: false,
                message: "Withdrawal is only available for USER or COORDINATOR"
            })
        }

        const {
            status,
            page,
            limit,
            searchTerm,
        } = req.query;
        const parsedPage = parsePositiveInteger(page, 1);
        const parsedLimit = parsePositiveInteger(limit, 20, 100);

        const result = await WithdrawalService.getMyWithdrawals({
            ownerId: userId,
            ownerRole: role,

            ...(typeof status === "string" &&
                status.trim()
                ? { status: status.trim() }
                : {}),

            ...(typeof searchTerm === "string" &&
                searchTerm.trim()
                ? { searchTerm: searchTerm.trim() }
                : {}),

            page: parsedPage,
            limit: parsedLimit,
        });

        return res.status(200).json({
            success: true,
            data: result.data,
            total: result.pagination.total,
            currentPage: result.pagination.page,
            totalPages: result.pagination.totalPages
        })
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to fetch withdrawal requests"
        })
    }
}

export const getMyWithdrawalById = async (req: Request, res: Response) => {
    try {
        const { withdrawalRequestId } = req.params;
        const userId = req.user?.userId;
        const role = req.user?.role;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user not found"
            })
        }

        if (role !== Role.USER && role !== Role.COORDINATOR) {
            return res.status(403).json({
                success: false,
                message: "Withdrawal is only available for USER or COORDINATOR"
            })
        }

        const data = await WithdrawalService.getMyWithdrawalById({ withdrawalRequestId: withdrawalRequestId as string, ownerId: userId, ownerRole: role });
        return res.status(200).json({
            success: true,
            data
        })
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to fetch withdrawal request"
        })
    }
}

export const cancelWithdrawal = async (req: Request, res: Response) => {
    try {
        const { withdrawalRequestId } = req.params;
        const userId = req.user?.userId;
        const role = req.user?.role;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated user not found",
            });
        }

        if (role !== Role.USER && role !== Role.COORDINATOR) {
            return res.status(403).json({
                success: false,
                message: "Withdrawal is only available for USER or COORDINATOR",
            });
        }

        const data = await WithdrawalService.cancelWithdrawal({ withdrawalRequestId: withdrawalRequestId as string, ownerId: userId, ownerRole: role, reason: req.body.reason });

        return res.status(200).json({
            success: true,
            message: "Withdrawal request cancelled successfully",
            data,
        });
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to cancel withdrawal request",
        });
    }
};

export const getAllWithdrawalsAdmin = async (
    req: Request,
    res: Response
) => {
    try {
        const {
            status,
            ownerRole,
            ownerId,
            page,
            limit,
            sortOrder,
            searchTerm,
        } = req.query;

        const parsedPage = parsePositiveInteger(
            page,
            1
        );

        const parsedLimit = parsePositiveInteger(
            limit,
            20,
            100
        );

        const validOwnerRole =
            ownerRole === Role.USER ||
                ownerRole === Role.COORDINATOR
                ? ownerRole
                : undefined;

        const result =
            await WithdrawalService.getAllWithdrawals({
                ...(typeof status === "string" &&
                    status.trim()
                    ? { status: status.trim() }
                    : {}),

                ...(validOwnerRole
                    ? { ownerRole: validOwnerRole }
                    : {}),

                ...(typeof ownerId === "string" &&
                    ownerId.trim()
                    ? { ownerId: ownerId.trim() }
                    : {}),

                ...(typeof searchTerm === "string" &&
                    searchTerm.trim()
                    ? { searchTerm: searchTerm.trim() }
                    : {}),

                page: parsedPage,

                limit: parsedLimit,

                sortOrder:
                    sortOrder === "asc"
                        ? "asc"
                        : "desc",
            });

        return res.status(200).json({
            success: true,
            data: result.data,
            total: result.pagination.total,
            currentPage: result.pagination.page,
            totalPages: result.pagination.totalPages,
        });
    } catch (error: any) {
        return res.status(
            getErrorStatus(error.message)
        ).json({
            success: false,
            message:
                error.message ||
                "Failed to fetch withdrawal requests",
        });
    }
};

export const exportAdminWithdrawalsCsv = async (
    req: Request,
    res: Response
) => {
    try {
        const {
            withdrawalIds,
            columns = [...WITHDRAWAL_EXPORT_COLUMNS],
        } = req.body ?? {};

        // Validate withdrawal IDs.
        if (
            !Array.isArray(withdrawalIds) ||
            withdrawalIds.length === 0 ||
            withdrawalIds.length > 1000
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Between 1 and 1000 withdrawal IDs are required",
            });
        }

        if (
            withdrawalIds.some(
                id =>
                    typeof id !== "string" ||
                    !/^[a-fA-F0-9]{24}$/.test(id)
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid withdrawal ID",
            });
        }

        // Validate requested export columns.
        if (
            !Array.isArray(columns) ||
            columns.length === 0 ||
            columns.length >
            WITHDRAWAL_EXPORT_COLUMNS.length
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Invalid withdrawal export columns",
            });
        }

        const allowedColumns = new Set<string>(
            WITHDRAWAL_EXPORT_COLUMNS
        );

        if (
            columns.some(
                column =>
                    typeof column !== "string" ||
                    !allowedColumns.has(column)
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Unsupported withdrawal export column",
            });
        }

        // Remove duplicate IDs and columns.
        const uniqueWithdrawalIds = [
            ...new Set<string>(
                withdrawalIds.map(
                    (id: string) => id.toLowerCase()
                )
            ),
        ];

        const selectedColumns = [
            ...new Set<WithdrawalExportColumn>(
                columns as WithdrawalExportColumn[]
            ),
        ];

        // Retrieve only fields required for the report.
        const withdrawals =
            await WithdrawalRequest.find({
                _id: {
                    $in: uniqueWithdrawalIds.map(
                        id => new Types.ObjectId(id)
                    ),
                },
            })
                .select([
                    "_id",
                    "ownerId",
                    "ownerRole",
                    "amount",
                    "status",
                    "createdAt",
                ].join(" "))
                .populate<{
                    ownerId: {
                        _id: Types.ObjectId;
                        fullName?: string;
                        role?: Role;
                    } | null;
                }>({
                    path: "ownerId",
                    select: "fullName role",
                })
                .maxTimeMS(15000)
                .lean();

        // Reject incomplete financial exports.
        if (
            withdrawals.length !==
            uniqueWithdrawalIds.length
        ) {
            return res.status(404).json({
                success: false,
                message:
                    "One or more withdrawals are unavailable for export",
            });
        }

        const withdrawalMap = new Map(
            withdrawals.map(withdrawal => [
                withdrawal._id.toString(),
                withdrawal,
            ])
        );

        // Preserve requested record order.
        const rows = uniqueWithdrawalIds.map(id => {
            const withdrawal =
                withdrawalMap.get(id)!;

            const amount =
                typeof withdrawal.amount === "number" &&
                    Number.isFinite(withdrawal.amount)
                    ? withdrawal.amount
                    : null;

            const values: Record<
                WithdrawalExportColumn,
                unknown
            > = {
                requestedBy:
                    withdrawal.ownerId?.fullName ??
                    withdrawal.ownerId?._id?.toString() ??
                    null,

                ownerRole:
                    withdrawal.ownerRole ??
                    withdrawal.ownerId?.role,

                withdrawalId:
                    withdrawal._id.toString(),

                amount,

                status:
                    withdrawal.status,

                createdAt:
                    withdrawal.createdAt,
            };

            return selectedColumns
                .map(column =>
                    escapeCsv(values[column])
                )
                .join(",");
        });

        // Generate CSV using selected columns.
        const csv = [
            selectedColumns
                .map(escapeCsv)
                .join(","),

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
            `attachment; filename="withdrawals-${date}.csv"`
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
            "Admin withdrawal export failed",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                "Unable to export withdrawal records",
        });
    }
};

export const getWithdrawalByIdAdmin = async (req: Request, res: Response) => {
    try {
        const { withdrawalRequestId } = req.params;
        const data = await WithdrawalService.getWithdrawalById(withdrawalRequestId as string);

        return res.status(200).json({
            success: true,
            data,
        });
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to fetch withdrawal request",
        });
    }
};

export const approveWithdrawal = async (req: Request, res: Response,) => {
    try {
        const { withdrawalRequestId } = req.params;
        const adminId = req.user?.userId;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated admin not found",
            });
        }

        const data = await WithdrawalService.approveWithdrawal({ withdrawalRequestId: withdrawalRequestId as string, adminId });

        return res.status(200).json({
            success: true,
            message: "Withdrawal approved successfully",
            data,
        });
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to approve withdrawal request",
        });
    }
};

export const markWithdrawalProcessing = async (req: Request, res: Response) => {
    try {
        const { withdrawalRequestId } = req.params;
        const adminId = req.user?.userId;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated admin not found",
            });
        }

        const data = await WithdrawalService.markProcessing({ withdrawalRequestId: withdrawalRequestId as string, adminId, adminNotes: req.body.adminNotes });

        return res.status(200).json({
            success: true,
            message: "Withdrawal marked as processing",
            data,
        });
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to mark withdrawal as processing",
        });
    }
};

export const rejectWithdrawal = async (req: Request, res: Response,) => {
    try {
        const { withdrawalRequestId } = req.params;
        const adminId = req.user?.userId;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated admin not found",
            });
        }

        const data = await WithdrawalService.rejectWithdrawal({ withdrawalRequestId: withdrawalRequestId as string, adminId, reason: req.body.reason, adminNotes: req.body.adminNotes });

        return res.status(200).json({
            success: true,
            message: "Withdrawal rejected successfully",
            data,
        });
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to reject withdrawal request",
        });
    }
};

export const markWithdrawalPaid = async (req: Request, res: Response) => {
    try {
        const { withdrawalRequestId } = req.params;
        const adminId = req.user?.userId;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Authenticated admin not found",
            });
        }

        const data = await WithdrawalService.markPaid({
            withdrawalRequestId: withdrawalRequestId as string,
            adminId,
            paymentMethod: req.body.paymentMethod,
            paymentReference: req.body.paymentReference,
            adminNotes: req.body.adminNotes,
        });

        return res.status(200).json({
            success: true,
            message: "Withdrawal marked as paid successfully",
            data,
        });
    } catch (error: any) {
        return res.status(getErrorStatus(error.message)).json({
            success: false,
            message: error.message || "Failed to mark withdrawal as paid",
        });
    }
};