import { BookingPaymentIncident } from "../models/booking-payment-incident.model.js";
import { HomepageEnquiry } from "../models/homepage.model.js";
import { OutboxEvent } from "../models/outbox-event.model.js";
import { BookingResolution } from "../models/booking-resolution.model.js";
import { getCronHealth } from "../background/health.service.js";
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
        const reviewFilter = {
            isDeleted: false,
            "lifecycleReview.flaggedAt": { $exists: true },
            status: { $in: ["ASSIGNED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] },
        };
        let cronPromise;
        const cronHealth = () => (cronPromise ??= getCronHealth(now.getTime()));
        const definitions = [
            {
                key: "openPaymentIncidents",
                permissions: ["finance.refund_read"],
                loader: () => BookingPaymentIncident.countDocuments({ status: "OPEN" }).maxTimeMS(10000).exec(),
            },
            {
                key: "manualReviewBookings",
                permissions: ["booking.read"],
                loader: () => Booking.countDocuments(reviewFilter).maxTimeMS(10000).exec(),
            },
            {
                key: "noShowBookings",
                permissions: ["booking.read"],
                // A cancelled booking can still have an open manual review, but no
                // longer awaits arrival.
                loader: () => Booking.countDocuments({
                    ...reviewFilter,
                    status: "ASSIGNED",
                    "lifecycleReview.reason": "MISSED_ARRIVAL",
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "pendingPartialSettlements",
                permissions: ["booking.read"],
                loader: () => Booking.countDocuments({
                    ...reviewFilter,
                    status: { $in: ["COMPLETED", "CANCELLED"] },
                    "coordinatorSettlement.status": "NOT_CREDITED",
                    "coordinatorSettlement.settledAt": null,
                    $or: [
                        { "lifecycleReview.reason": "PARTIAL_EXECUTION_SETTLEMENT" },
                        { status: "COMPLETED" },
                        { "execution.startedAt": { $ne: null } },
                    ],
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "pendingSettlementReversals",
                permissions: ["booking.read", "finance.refund_read"],
                loader: () => BookingResolution.countDocuments({ status: "PENDING_FUNDS" }).maxTimeMS(10000).exec(),
            },
            {
                key: "stalledExecutions",
                permissions: ["booking.read"],
                loader: () => Booking.countDocuments({
                    ...reviewFilter,
                    status: "IN_PROGRESS",
                    "lifecycleReview.reason": "STALLED_EXECUTION",
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "activeHomepageEnquiries",
                permissions: ["user_query.read"],
                loader: () => HomepageEnquiry.countDocuments({
                    $or: [{ status: { $in: ["PENDING", "ONGOING"] } }, { status: { $exists: false } }],
                })
                    .maxTimeMS(10000)
                    .exec(),
            },
            {
                key: "failedBackgroundJobs",
                permissions: ["booking.read"],
                loader: async () => (await cronHealth()).filter((job) => ["FAILED", "PARTIAL_FAILURE"].includes((job.lastStatus === "RUNNING" ? job.recentRuns.at(-1)?.status : job.lastStatus) ?? "")).length,
            },
            {
                key: "unhealthyBackgroundJobs",
                permissions: ["booking.read"],
                loader: async () => (await cronHealth()).filter((job) => !["HEALTHY", "RUNNING"].includes(job.health)).length,
            },
            {
                key: "notificationDeadLetters",
                permissions: ["notifications.email_logs_read"],
                loader: () => OutboxEvent.countDocuments({ status: "DEAD_LETTER" }).maxTimeMS(10000).exec(),
            },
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