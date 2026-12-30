import { User } from "../models/user.model.js";
import { Booking } from "../models/booking.model.js";
import { Review } from "../models/review.model.js";
import { UserQuery } from "../models/userQuery.model.js";
import { WithdrawalRequest } from "../models/withdrawal-request.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { AuthorizationService } from "./authorization.service.js";
import { Role } from "../types/rbac.js";
import { ApprovalStatus, VerificationStatus } from "../types/enums.js";
export class DashboardActionsService {
    static async getActions(adminId) {
        const access = await AuthorizationService.resolve(adminId);
        if (!access) {
            return null;
        }
        const now = new Date();
        const activeAccountFilter = {
            isActive: true,
            isOtpVerified: true,
            isComplete: true,
        };
        const pendingIdentityFilter = {
            ...activeAccountFilter,
            "documentVerification.status": VerificationStatus.PENDING,
            $or: [
                {
                    "documentVerification.aadharCard": {
                        $type: "string",
                        $ne: "",
                    },
                },
                {
                    "documentVerification.panCard": {
                        $type: "string",
                        $ne: "",
                    },
                },
            ],
        };
        const paidBookingFilter = {
            isDeleted: false,
            "payment.status": {
                $in: ["PAID", "PARTIAL_REFUND"],
            },
        };
        const definitions = [
            {
                key: "coordinatorApprovals",
                permissions: ["coordinator.read", "coordinator.approve"],
                loader: () => User.countDocuments({
                    ...activeAccountFilter,
                    role: Role.COORDINATOR,
                    "coordinatorProfile.approvalStatus": ApprovalStatus.PENDING,
                    isDocumentVerified: true,
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "customerKyc",
                permissions: ["user.read", "user.verify_documents"],
                loader: () => User.countDocuments({
                    ...pendingIdentityFilter,
                    role: Role.USER,
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "coordinatorKyc",
                permissions: ["coordinator.read", "coordinator.verify_documents"],
                loader: () => User.countDocuments({
                    ...pendingIdentityFilter,
                    role: Role.COORDINATOR,
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "unassignedBookings",
                permissions: ["booking.read"],
                loader: () => Booking.countDocuments({
                    ...paidBookingFilter,
                    status: {
                        $in: ["CONFIRMED", "ASSIGNMENT_PENDING"],
                    },
                    "assignment.assignedCoordinatorId": null,
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "overdueBookings",
                permissions: ["booking.read"],
                loader: () => Booking.countDocuments({
                    ...paidBookingFilter,
                    status: {
                        $in: ["CONFIRMED", "ASSIGNMENT_PENDING", "ASSIGNED"],
                    },
                    scheduledAt: {
                        $lte: now,
                    },
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "pendingWithdrawals",
                permissions: ["wallet.withdrawal.read", "wallet.withdrawal.approve"],
                loader: () => WithdrawalRequest.countDocuments({
                    status: "PENDING",
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "researchInProgress",
                permissions: ["family_research.read", "family_research.update"],
                loader: () => FamilyResearchRequest.countDocuments({
                    status: "IN_PROGRESS",
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "activeQueries",
                permissions: ["user_query.read"],
                loader: () => UserQuery.countDocuments({
                    isDeleted: false,
                    status: {
                        $in: ["PENDING", "ONGOING"],
                    },
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "flaggedReviews",
                permissions: ["review.read_all", "review.moderate"],
                loader: () => Review.countDocuments({
                    isDeleted: false,
                    moderationStatus: "FLAGGED",
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
        ];
        // Resolve each unique capability only once.
        const capabilities = [...new Set(definitions.flatMap((item) => item.permissions))];
        const permissionEntries = await Promise.all(capabilities.map(async (capability) => {
            const allowed = await AuthorizationService.allows(access, capability);
            return [capability, allowed];
        }));
        const permissionMap = new Map(permissionEntries);
        const authorizedDefinitions = definitions.filter((item) => item.permissions.every((permission) => permissionMap.get(permission) === true));
        const actions = await Promise.all(authorizedDefinitions.map(async (item) => {
            try {
                const count = await item.loader();
                return {
                    key: item.key,
                    status: "success",
                    count,
                };
            }
            catch (error) {
                console.error(`[Dashboard Actions] ${item.key} failed:`, error);
                return {
                    key: item.key,
                    status: "error",
                    count: null,
                };
            }
        }));
        return {
            generatedAt: now.toISOString(),
            actions,
        };
    }
}
//# sourceMappingURL=dashboard-actions.service.js.map