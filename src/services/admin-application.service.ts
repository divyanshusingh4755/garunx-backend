import { AccountEmailService } from "./account-email.service.js";
import bcrypt from "bcrypt";
import mongoose, { Types } from "mongoose";
import { AdminApplication } from "../models/admin-application.model.js";
import { User } from "../models/user.model.js";
import { Counter } from "../models/counter.model.js";
import { Role } from "../types/rbac.js";
import { generateUniqueCode } from "../utils/generateUniqueCode.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { escapeRegex } from "../utils/escapeRegex.js";

export class AdminApplicationService {
    static async submit(input: {
        fullName: string;
        email: string;
        phoneNumber?: string;
        password: string;
    }) {
        const email = input.email.trim().toLowerCase();
        const phoneNumber = input.phoneNumber?.trim();

        const existingAdmin = await User.exists({
            role: Role.ADMIN,
            $or: [
                { email },
                ...(phoneNumber ? [{ phoneNumber }] : []),
            ],
        });

        if (existingAdmin) {
            throw new Error("Account already exists");
        }

        const existingApplication = await AdminApplication.exists({
            status: "PENDING",
            $or: [
                { email },
                ...(phoneNumber ? [{ phoneNumber }] : []),
            ],
        });

        if (existingApplication) {
            throw new Error("Application already pending");
        }

        const passwordHash = await bcrypt.hash(input.password, 10);

        const application = await AdminApplication.create({
            fullName: input.fullName.trim(),
            email,
            ...(phoneNumber && { phoneNumber }),
            passwordHash,
            status: "PENDING",
        });

        await AccountEmailService.applicationEmail(application._id.toString(), "submitted");
        await AccountEmailService.notifyAdmins("admin.create", "AUTH_ADMIN_APPLICATION_PENDING", application._id.toString());

        return {
            applicationId: application._id.toString(),
            status: application.status,
        };
    }

    static async list(
        status = "PENDING",
        options: {
            page?: number;
            limit?: number;
            searchTerm?: string;
        } = {}
    ) {
        const {
            page = 1,
            limit = 17,
            searchTerm = "",
        } = options;

        if (
            !["PENDING", "APPROVED", "REJECTED"]
                .includes(status)
        ) {
            throw new Error(
                "Invalid application status"
            );
        }

        const safePage =
            Number.isSafeInteger(page) &&
                page > 0 &&
                page <= 1000000
                ? page
                : 1;

        const safeLimit =
            Number.isSafeInteger(limit) && limit > 0
                ? Math.min(limit, 100)
                : 17;

        const skip =
            (safePage - 1) * safeLimit;

        // Mandatory application status filter.
        const filter: Record<string, unknown> = {
            status,
        };

        // Server-side search.
        const term = searchTerm.trim();

        if (term.length > 100) {
            throw new Error(
                "searchTerm cannot exceed 100 characters"
            );
        }

        if (term) {
            const regex = new RegExp(
                escapeRegex(term),
                "i"
            );

            const conditions:
                Record<string, unknown>[] = [
                    { fullName: regex },
                    { email: regex },
                    { phoneNumber: regex },
                ];

            // Exact application ID search.
            if (/^[a-fA-F0-9]{24}$/.test(term)) {
                conditions.push({
                    _id: new Types.ObjectId(term),
                });
            }

            // Preserve partial application ID search.
            else if (/^[a-fA-F0-9]{1,23}$/.test(term)) {
                conditions.push({
                    $expr: {
                        $regexMatch: {
                            input: {
                                $toString: "$_id",
                            },
                            regex: escapeRegex(term),
                            options: "i",
                        },
                    },
                });
            }

            filter.$or = conditions;
        }

        const [data, total] = await Promise.all([
            AdminApplication.find(filter)
                .select("-passwordHash")
                .sort({
                    createdAt: -1,
                    _id: -1,
                })
                .skip(skip)
                .limit(safeLimit)
                .lean(),

            AdminApplication.countDocuments(filter),
        ]);

        return {
            data,

            total,

            currentPage: safePage,

            limit: safeLimit,

            totalPages: Math.max(
                1,
                Math.ceil(total / safeLimit)
            ),
        };
    }

    static async decide(applicationId: string, adminId: string, decision: "APPROVED" | "REJECTED") {
        if (!Types.ObjectId.isValid(applicationId) || !Types.ObjectId.isValid(adminId)) {
            throw new Error("Invalid ID");
        }

        const session = await mongoose.startSession();

        try {
            session.startTransaction();

            const application = await AdminApplication.findOne({ _id: applicationId, status: "PENDING" })
                .select("+passwordHash")
                .session(session);

            if (!application) {
                throw new Error("Pending application not found");
            }

            let createdAdminId: Types.ObjectId | undefined;

            if (decision === "APPROVED") {
                const existing = await User.exists({
                    role: Role.ADMIN,
                    $or: [
                        { email: application.email },
                        ...(application.phoneNumber
                            ? [{ phoneNumber: application.phoneNumber }]
                            : []),
                    ],
                }).session(session);

                if (existing) {
                    throw new Error("Admin account already exists");
                }

                const counter = await Counter.findOneAndUpdate(
                    { id: "userId" },
                    { $inc: { seq: 1 } },
                    {
                        new: true,
                        upsert: true,
                        session,
                    },
                );

                if (!counter) {
                    throw new Error("Unable to generate user reference");
                }

                const [admin] = await User.create(
                    [
                        {
                            fullName: application.fullName,
                            email: application.email,
                            ...(application.phoneNumber && {
                                phoneNumber: application.phoneNumber,
                            }),
                            password: application.passwordHash,
                            role: Role.ADMIN,
                            rbacRoles: [],
                            isOtpVerified: true,
                            isComplete: true,
                            isActive: true,
                            userReference: `GX-${counter.seq
                                .toString()
                                .padStart(4, "0")}`,
                            referralCode: `REF-${generateUniqueCode()}`,
                        },
                    ],
                    { session },
                );

                if (!admin) {
                    throw new Error("Failed to create admin");
                }

                createdAdminId = admin._id;
                application.adminId = createdAdminId;
            }

            application.status = decision;
            application.decidedBy = new Types.ObjectId(adminId);
            application.decidedAt = new Date();

            // No longer retain the application password hash.
            application.passwordHash = undefined as never;

            await application.save({ session });
            await session.commitTransaction();
            await AccountEmailService.applicationEmail(application._id.toString(), decision === "APPROVED" ? "approved" : "rejected");

            if (createdAdminId) {
                try {
                    await RedisCacheService.deleteByPattern(
                        CacheKeys.userListPattern(),
                    );
                } catch (error) {
                    console.error("Admin cache invalidation failed", error);
                }
            }

            return {
                applicationId: application._id.toString(),
                status: application.status,
                adminId: createdAdminId?.toString() ?? null,
            };
        } catch (error) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }
            throw error;
        } finally {
            await session.endSession();
        }
    }
}
