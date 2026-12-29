import type {
    Request,
    Response,
    NextFunction,
} from "express";

import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { AuthorizationService } from "../services/authorization.service.js";

type AccountAction =
    | "read"
    | "status"
    | "export"
    | "verify_documents";

type AccountSource =
    | "list"
    | "lookup"
    | "id"
    | "bodyId"
    | "exportIds";

const isSupportedRole = (role: unknown): boolean =>
    role === Role.USER ||
    role === Role.COORDINATOR;

const isValidId = (id: unknown): id is string =>
    typeof id === "string" &&
    /^[a-fA-F0-9]{24}$/.test(id);

export const requireAccountPermission = (
    action: AccountAction,
    source: AccountSource
) => {
    return async (
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> => {
        try {
            if (!req.user) {
                res.status(401).json({
                    success: false,
                    message: "Authentication required",
                });
                return;
            }

            if (req.user.role !== Role.ADMIN) {
                res.status(403).json({
                    success: false,
                    message: "Admin access required",
                });
                return;
            }

            const access =
                await AuthorizationService.resolve(
                    req.user.userId
                );

            if (!access) {
                res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
                return;
            }

            const roles = new Set<Role>();

            // Listing and email/phone lookup.
            if (
                source === "list" ||
                source === "lookup"
            ) {
                const requestedRole = req.query.role;

                if (
                    source === "list" &&
                    requestedRole === undefined
                ) {
                    roles.add(Role.USER);
                    roles.add(Role.COORDINATOR);
                } else {
                    if (!isSupportedRole(requestedRole)) {
                        res.status(400).json({
                            success: false,
                            message:
                                "Invalid customer or coordinator role",
                        });
                        return;
                    }

                    roles.add(requestedRole as Role);
                }
            }

            // Single-account operations.
            else if (
                source === "id" ||
                source === "bodyId"
            ) {
                const id =
                    source === "id"
                        ? req.params.id
                        : req.body?.userId;

                if (!isValidId(id)) {
                    res.status(400).json({
                        success: false,
                        message: "Invalid account ID",
                    });
                    return;
                }

                const account = await User.findOne({
                    _id: id,
                    role: {
                        $in: [
                            Role.USER,
                            Role.COORDINATOR,
                        ],
                    },
                })
                    .select("role")
                    .lean();

                if (!account) {
                    res.status(404).json({
                        success: false,
                        message: "Account not found",
                    });
                    return;
                }

                roles.add(account.role);
            }

            // Bulk account exports.
            else if (source === "exportIds") {
                const ids = req.body?.userIds;

                if (
                    !Array.isArray(ids) ||
                    ids.length === 0 ||
                    ids.length > 1000 ||
                    !ids.every(isValidId)
                ) {
                    res.status(400).json({
                        success: false,
                        message: "Invalid account IDs",
                    });
                    return;
                }

                const uniqueIds = [
                    ...new Set<string>(
                        ids.map(id => id.toLowerCase())
                    ),
                ];

                const accounts = await User.find({
                    _id: {
                        $in: uniqueIds,
                    },
                    role: {
                        $in: [
                            Role.USER,
                            Role.COORDINATOR,
                        ],
                    },
                })
                    .select("role")
                    .lean();

                if (
                    accounts.length !== uniqueIds.length
                ) {
                    res.status(404).json({
                        success: false,
                        message:
                            "One or more accounts were not found",
                    });
                    return;
                }

                accounts.forEach(account => {
                    roles.add(account.role);
                });

                req.body.userIds = uniqueIds;
            }

            if (!roles.size) {
                res.status(403).json({
                    success: false,
                    message: "Access denied",
                });
                return;
            }

            for (const role of roles) {
                const prefix =
                    role === Role.COORDINATOR
                        ? "coordinator"
                        : "user";

                const requiredCapabilities =
                    action === "export"
                        ? [
                            `${prefix}.read`,
                            `${prefix}.export`,
                        ]
                        : [
                            `${prefix}.${action}`,
                        ];

                for (
                    const capability
                    of requiredCapabilities
                ) {
                    const allowed =
                        await AuthorizationService.allows(
                            access,
                            capability
                        );

                    if (!allowed) {
                        res.status(403).json({
                            success: false,
                            message:
                                "Access denied. Missing required permission",
                        });

                        return;
                    }
                }
            }

            res.locals.authorizedAccountRoles = [
                ...roles,
            ];

            next();
        } catch (error) {
            console.error(
                "Account authorization failed:",
                error
            );

            res.status(500).json({
                success: false,
                message:
                    "Unable to verify account permissions",
            });
        }
    };
};