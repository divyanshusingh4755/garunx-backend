import { auditAdmin } from "../middleware/admin-audit.js";
import { requireAdminPermission } from "../middleware/requireAdminPermission.js";
import { getAdminReconciliation } from "../controllers/admin-reconciliation.controller.js";
import { getFinanceOverview } from "../controllers/admin-finance-overview.controller.js";
import {
  listAdminRefunds,
  getAdminRefund,
  exportAdminRefundsCsv,
} from "../controllers/admin-refund.controller.js";
import { Router } from "express";
import { BookingService } from "../services/booking.service.js";
import { body, param, query } from "express-validator";
import { authenticate } from "../middleware/authenticate.js";
import {
  paymentStatus,
  retryPayment,
  expirePayments,
  getMyBookings,
  getMyBookingById,
  cancelBooking,
  rescheduleBooking,
  updateBookingNotes,
  getAllBookings,
  getBookingById,
  getBookingStats,
  searchBookings,
  updateBookingStatus,
  refundBooking,
  getAvailableCoordinators,
  selectCoordinator,
  respondToAssignment,
  requestReassignment,
  getCoordinatorBookingList,
  processAssignmentTimeouts,
  getBookingExecution,
  markCoordinatorArrived,
  verifyBookingOtp,
  startBookingService,
  completeBookingService,
  skipBookingService,
  addBookingMilestone,
  completeBookingExecution,
  generateBookingOtp,
  getBookingInvoice,
  getBeneficiaryBooking,
  exportBookingsCsv,
  getCoordinatorSelectionConfig,
  updateCoordinatorSelectionConfig,
  exportBookingPaymentsCsv,
} from "../controllers/booking.controllers.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { Role } from "../types/rbac.js";
import { requirePermission } from "../middleware/rbac.js";
import { validate } from "../utils/validate.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";

const router = Router();

const bookingIdValidation = [
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  validate,
];

const cartIdValidation = [param("cartId").isMongoId().withMessage("Invalid cart ID"), validate];

const executionValidation = [
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  param("executionId").isUUID().withMessage("Invalid execution ID"),
  validate,
];

const exportBookingsValidation = [
  body("bookingIds")
    .isArray({
      min: 1,
      max: 1000,
    })
    .withMessage("bookingIds must contain between 1 and 1000 booking IDs"),

  body("bookingIds.*")
    .isString()
    .withMessage("Each bookingId must be a string")
    .bail()
    .isMongoId()
    .withMessage("Each bookingId must be a valid MongoDB ID"),

  validate,
];

export const coordinatorSelectionConfigValidation = [
  body("matchCaste").isBoolean().withMessage("matchCaste must be boolean"),
  body("matchGotra").isBoolean().withMessage("matchGotra must be boolean"),
  body("minRating").isFloat({ min: 0, max: 5 }).withMessage("minRating must be between 0 and 5"),
  body("minCompletedBookings")
    .isInt({ min: 0 })
    .withMessage("minCompletedBookings must be a non-negative integer"),
  body("autoAssignmentEnabled").custom((value) => {
    if (value !== null && typeof value !== "boolean") {
      throw new Error("autoAssignmentEnabled must be boolean or null");
    }
    return true;
  }),

  body("sortBy")
    .isIn(["rating", "completedBookings", "acceptanceRate"])
    .withMessage("Invalid coordinator sort field"),
  body("sortOrder").isIn(["asc", "desc"]).withMessage("sortOrder must be asc or desc"),
  body("isActive").isBoolean().withMessage("isActive must be boolean"),
  validate,
];

export const bookingStatsValidation = [
  query("startDate")
    .optional()
    .isISO8601()
    .withMessage("startDate must be a valid date in YYYY-MM-DD format"),
  query("endDate")
    .optional()
    .isISO8601()
    .withMessage("startDate must be a valid date in YYYY-MM-DD format"),
  validate,
];

const exportAdminRefundsValidation = [
  body("refundIds")
    .isArray({
      min: 1,
      max: 1000,
    })
    .withMessage("refundIds must contain between 1 and 1000 refund IDs"),

  body("refundIds.*")
    .isString()
    .withMessage("Each refund ID must be a string")
    .bail()
    .trim()
    .isLength({
      min: 1,
      max: 100,
    })
    .withMessage("Each refund ID must contain between 1 and 100 characters"),

  validate,
];

// PUBLIC ROUTES
router.get(
  "/view/:token",
  param("token")
    .isString()
    .isLength({ min: 64, max: 64 })
    .withMessage("Invalid booking access token"),
  validate,
  getBeneficiaryBooking,
);

// USER - MY BOOKINGS
router.get(
  "/my-bookings",
  authenticate,
  authorizeRoles(Role.USER),

  optionalSearchValidation("searchTerm", 100),

  query("page").optional().isInt({ min: 1 }).withMessage("page must be a positive integer"),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("limit must be between 1 and 100"),

  query("sortOrder").optional().isIn(["asc", "desc"]).withMessage("sortOrder must be asc or desc"),

  validate,

  getMyBookings,
);

router.get(
  "/my-bookings/:bookingId",
  authenticate,
  authorizeRoles(Role.USER, Role.COORDINATOR),
  bookingIdValidation,
  getMyBookingById,
);

// COORDINATOR - STATIC ROUTES
router.get(
  "/coordinator/bookings",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  optionalSearchValidation("searchTerm", 100),
  validate,
  getCoordinatorBookingList,
);

// ADMIN - CONFIGURATION
router.get(
  "/admin/coordinator-selection-config",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("booking.config_read"),
  getCoordinatorSelectionConfig,
);

router.put(
  "/admin/coordinator-selection-config",

  authenticate,

  auditAdmin("admin.booking.update_coordinator_selection_config", "booking"),

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.config_change"),

  coordinatorSelectionConfigValidation,

  updateCoordinatorSelectionConfig,
);

// ADMIN - SYSTEM ACTIONS
router.post(
  "/system/expire-payments",

  authenticate,

  auditAdmin("admin.booking.expire_pending_payments", "booking"),

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.expire_payments"),

  expirePayments,
);

// ADMIN - EXPORT / STATS / SEARCH / LIST
router.post(
  "/export",

  authenticate,

  auditAdmin("admin.booking.export_bookings_csv", "booking"),

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.read"),

  requirePermission("booking.export"),

  exportBookingsValidation,

  exportBookingsCsv,
);

router.post(
  "/payments/export",

  authenticate,

  auditAdmin("admin.booking.export_booking_payments_csv", "booking"),

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.read"),

  requirePermission("booking.export"),

  exportBookingsValidation,

  exportBookingPaymentsCsv,
);

router.get(
  "/stats",
  authenticate,
  authorizeRoles(Role.ADMIN, Role.COORDINATOR),
  requireAdminPermission("booking.read"),
  bookingStatsValidation,
  getBookingStats,
);

router.get(
  "/search",

  authenticate,

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.read"),

  requirePermission("booking.search"),

  query("query")
    .custom((value, { req }) => {
      if (typeof value !== "string" || typeof req.query?.query !== "string") {
        throw new Error("Search query must be a single string");
      }

      return true;
    })
    .bail()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage("Search query must contain between 1 and 100 characters"),

  validate,

  searchBookings,
);

router.get(
  "/",

  authenticate,

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.read"),

  query("page").optional().isInt({ min: 1 }).withMessage("page must be a positive integer"),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("limit must be between 1 and 100"),

  query("sortOrder").optional().isIn(["asc", "desc"]).withMessage("sortOrder must be asc or desc"),

  optionalSearchValidation("searchTerm", 100),

  validate,

  getAllBookings,
);

router.get(
  "/admin/finance-reconciliation",

  authenticate,
  authorizeRoles(Role.ADMIN),

  requirePermission("finance.overview_read"),
  requirePermission("finance.wallet_read"),
  requirePermission("finance.ledger_read"),
  requirePermission("finance.refund_read"),
  requirePermission("wallet.withdrawal.read"),
  requirePermission("booking.read"),

  query("searchTerm")
    .optional()
    .custom((value) => typeof value === "string")
    .withMessage("searchTerm must be a string")
    .bail()
    .trim()
    .isLength({ max: 100 })
    .withMessage("searchTerm cannot exceed 100 characters"),

  validate,

  getAdminReconciliation,
);

router.get(
  "/admin/finance-overview",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("finance.overview_read"),
  getFinanceOverview,
);
router.get(
  "/admin/refunds",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("finance.refund_read"),
  query("page").optional().isInt({ min: 1, max: 100000 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),
  optionalSearchValidation("searchTerm", 100),
  query("source").optional().isIn(["AUTOMATIC", "MANUAL"]),
  query("paymentStatus").optional().isIn(["PARTIAL_REFUND", "REFUNDED"]),
  validate,
  listAdminRefunds,
);
router.get(
  "/admin/refunds/:refundId",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("finance.refund_read"),
  param("refundId").isString().isLength({ min: 1, max: 100 }),
  validate,
  getAdminRefund,
);
router.post(
  "/admin/refunds/export",

  authenticate,

  auditAdmin("admin.booking.export_refunds_csv", "booking"),

  authorizeRoles(Role.ADMIN),

  requirePermission("finance.refund_read"),
  requirePermission("finance.refund_export"),

  exportAdminRefundsValidation,

  exportAdminRefundsCsv,
);

// ADMIN - BOOKING-SPECIFIC PREFIXED ROUTES
router.get(
  "/admin/:bookingId/invoice",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("booking.read"),
  bookingIdValidation,
  getBookingInvoice,
);

// PAYMENT ROUTES
router.get(
  "/:cartId/payment-status",
  authenticate,
  authorizeRoles(Role.USER),
  cartIdValidation,
  paymentStatus,
);
router.post(
  "/:bookingId/retry-payment",
  authenticate,
  authorizeRoles(Role.USER),
  bookingIdValidation,
  retryPayment,
);

// USER - BOOKING MANAGEMENT
router.post(
  "/:bookingId/cancel",
  authenticate,
  authorizeRoles(Role.USER, Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("reason")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Cancellation reason is required")
    .isLength({ max: 500 })
    .withMessage("Cancellation reason cannot exceed 500 characters"),
  validate,
  cancelBooking,
);
router.patch(
  "/:bookingId/reschedule",
  authenticate,
  authorizeRoles(Role.USER),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("scheduledAt").isISO8601().withMessage("Valid scheduledAt is required"),
  body("reason")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Reschedule reason is required")
    .isLength({ max: 500 })
    .withMessage("Reschedule reason cannot exceed 500 characters"),
  validate,
  rescheduleBooking,
);
router.post(
  "/:bookingId/reschedule/cancel",
  authenticate,
  authorizeRoles(Role.USER),
  param("bookingId").isMongoId(),
  validate,
  async (req, res, next) => {
    try {
      if (!req.user?.userId || typeof req.params.bookingId !== "string")
        return void res.status(401).json({ success: false, message: "Unauthorized" });
      res.json({
        success: true,
        data: await BookingService.cancelPendingReschedule(req.params.bookingId, req.user.userId),
      });
    } catch (error) {
      next(error);
    }
  },
);
router.patch(
  "/:bookingId/notes",
  authenticate,
  authorizeRoles(Role.USER),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("notes")
    .isString()
    .withMessage("Notes must be a string")
    .isLength({ max: 1000 })
    .withMessage("Notes cannot exceed 1000 characters"),
  validate,
  updateBookingNotes,
);

// COORDINATOR AVAILABILITY / SELECTION
router.get(
  "/:bookingId/available-coordinators",
  authenticate,
  authorizeRoles(Role.USER, Role.COORDINATOR),
  optionalSearchValidation("searchTerm", 100),
  bookingIdValidation,
  getAvailableCoordinators,
);

// ASSIGNMENT
router.post(
  "/:bookingId/assignment/select",
  authenticate,
  authorizeRoles(Role.USER, Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("coordinatorId").isMongoId().withMessage("Invalid coordinator ID"),
  body("scheduledAt").optional().isISO8601().withMessage("Invalid scheduledAt"),
  body("rescheduleReason")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage("Reschedule reason cannot exceed 500 characters"),
  validate,
  selectCoordinator,
);
router.post(
  "/:bookingId/assignment/respond",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("action").isIn(["ACCEPT", "REJECT"]).withMessage("Action must be ACCEPT or REJECT"),
  body("reason")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage("Reason cannot exceed 500 characters"),
  validate,
  respondToAssignment,
);
router.post(
  "/:bookingId/assignment/reassign",
  authenticate,
  authorizeRoles(Role.USER, Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("reason")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Reassignment reason is required")
    .isLength({ max: 500 })
    .withMessage("Reason cannot exceed 500 characters"),
  validate,
  requestReassignment,
);

// Privileged support recovery: automatic replacement without releasing current coordinator.
router.post(
  "/:bookingId/assignment/admin-reassign",
  authenticate,
  auditAdmin("admin.booking.request_reassignment", "booking", "bookingId"),
  authorizeRoles(Role.ADMIN),
  requirePermission("booking.status"),
  param("bookingId").isMongoId(),
  body("reason").isString().trim().isLength({ min: 1, max: 500 }),
  validate,
  async (req, res, next) => {
    try {
      if (!req.user?.userId || typeof req.params.bookingId !== "string")
        return void res.status(401).json({ success: false, message: "Unauthorized" });
      const data = await BookingService.requestReassignment({
        bookingId: req.params.bookingId,
        requestedBy: req.user.userId,
        requestedByRole: "ADMIN",
        reason: req.body.reason,
      });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

// EXECUTION - SERVICE LEVEL ACTIONS
router.post(
  "/:bookingId/execution/services/:executionId/start",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  executionValidation,
  startBookingService,
);
router.post(
  "/:bookingId/execution/services/:executionId/complete",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  executionValidation,
  completeBookingService,
);
router.post(
  "/:bookingId/execution/services/:executionId/skip",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  param("executionId").isUUID().withMessage("Invalid execution ID"),
  body("reason")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Skip reason is required")
    .isLength({ max: 500 })
    .withMessage("Skip reason cannot exceed 500 characters"),
  validate,
  skipBookingService,
);

// EXECUTION - MILESTONES / OTP / ARRIVAL / COMPLETION
router.post(
  "/:bookingId/execution/milestones",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("code").isString().notEmpty().withMessage("Milestone code is required"),
  body("notes")
    .optional()
    .isString()
    .isLength({ max: 500 })
    .withMessage("Notes cannot exceed 500 characters"),
  validate,
  addBookingMilestone,
);
router.post(
  "/:bookingId/execution/generate-otp",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  bookingIdValidation,
  generateBookingOtp,
);
router.post(
  "/:bookingId/execution/verify-otp",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("otp")
    .matches(/^\d{6}$/)
    .withMessage("OTP must contain exactly 6 digits"),
  validate,
  verifyBookingOtp,
);
router.post(
  "/:bookingId/execution/arrived",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  bookingIdValidation,
  markCoordinatorArrived,
);
router.post(
  "/:bookingId/execution/complete",
  authenticate,
  authorizeRoles(Role.COORDINATOR),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("proofUrls").isArray({ min: 1 }).withMessage("At least one completion proof is required"),
  body("proofUrls.*").isURL().withMessage("Every proof URL must be valid"),
  body("notes")
    .optional()
    .isString()
    .isLength({ max: 1000 })
    .withMessage("Notes cannot exceed 1000 characters"),
  validate,
  completeBookingExecution,
);

// EXECUTION - GENERIC DETAIL
// Keep after more-specific execution routes.
router.get(
  "/:bookingId/execution",
  authenticate,
  authorizeRoles(Role.USER, Role.COORDINATOR),
  bookingIdValidation,
  getBookingExecution,
);

// ADMIN - BOOKING ACTIONS
router.patch(
  "/:bookingId/status",
  authenticate,
  auditAdmin("admin.booking.update_booking_status", "booking", "bookingId"),
  authorizeRoles(Role.ADMIN),
  requirePermission("booking.status"),
  param("bookingId").isMongoId().withMessage("Invalid booking ID"),
  body("reason")
    .optional()
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage("Reason cannot exceed 500 characters"),
  body("status")
    .isIn([
      "PENDING_PAYMENT",
      "CONFIRMED",
      "ASSIGNMENT_PENDING",
      "ASSIGNED",
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
      "EXPIRED",
    ])
    .withMessage("Invalid booking status"),
  validate,
  updateBookingStatus,
);

router.post(
  "/:bookingId/refund",

  authenticate,

  auditAdmin("admin.booking.refund_booking", "booking", "bookingId"),

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.refund"),

  param("bookingId").isMongoId().withMessage("Invalid booking ID"),

  body("amount")
    .isFloat({ gt: 0 })
    .withMessage("Refund amount must be greater than zero")
    .toFloat(),

  body("reason")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Refund reason is required")
    .isLength({ max: 500 })
    .withMessage("Refund reason cannot exceed 500 characters"),

  validate,

  refundBooking,
);

// USER - INVOICE
router.get(
  "/:bookingId/invoice",
  authenticate,
  authorizeRoles(Role.USER),
  bookingIdValidation,
  getBookingInvoice,
);

// GENERIC BOOKING DETAIL
// IMPORTANT: Keep this as the LAST /:bookingId route.
router.get(
  "/:bookingId",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("booking.read"),
  bookingIdValidation,
  getBookingById,
);

export default router;
