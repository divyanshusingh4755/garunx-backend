import { auditAdmin } from "../middleware/admin-audit.js";
import { Router } from "express";
import { body, param, query } from "express-validator";
import { getFamilyResearchPricing, getFamilyResearchAdminConfig, updateFamilyResearchConfig } from "../controllers/family-research-config.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
import { cancelFamilyResearchRequest, completeFamilyResearchRequest, createFamilyResearchRequest, getAdminFamilyResearchRequestById, getAdminFamilyResearchRequests, getMyFamilyResearchRequestById, getMyFamilyResearchRequests, processFamilyResearchRefund, } from "../controllers/family-research-request.controller.js";
import { FamilyLinkRelation } from "../types/enums.js";
import { createFamilyResearchPayment, getFamilyResearchPaymentStatus } from "../controllers/family-research-payment.controller.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";

const router = Router();

const RESEARCH_REQUEST_STATUSES = ["ALL", "PENDING_PAYMENT", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
const RESEARCH_PAYMENT_STATUSES = ["ALL", "PENDING", "PAID", "FAILED", "REFUND_PENDING", "REFUNDED", "REFUND_FAILED"];
const researchListValidation = [
    query("page")
        .optional()
        .isInt({ min: 1, max: 100000 })
        .withMessage("Page must be a positive integer")
        .toInt(),

    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),

    query("status")
        .optional()
        .isString()
        .bail()
        .isIn(RESEARCH_REQUEST_STATUSES)
        .withMessage("Invalid research request status"),

    query("paymentStatus")
        .optional()
        .isString()
        .bail()
        .isIn(RESEARCH_PAYMENT_STATUSES)
        .withMessage("Invalid research payment status"),

    query("bookingId")
        .optional()
        .isString()
        .bail()
        .isMongoId()
        .withMessage("Invalid booking ID"),

    optionalSearchValidation("searchTerm", 120),
];

const adminResearchListValidation = [
    ...researchListValidation,

    query("customerId")
        .optional()
        .isString()
        .bail()
        .isMongoId()
        .withMessage("Invalid customer ID"),

    query("treeOwnerId")
        .optional()
        .isString()
        .bail()
        .isMongoId()
        .withMessage("Invalid tree owner ID"),
];

router.use(authenticate);

// USER / COORDINATOR
router.get("/pricing", authorizeRoles(Role.USER, Role.COORDINATOR, Role.ADMIN), getFamilyResearchPricing);

// ADMIN
router.get(
    "/admin/pricing",
    authorizeRoles(Role.ADMIN),
    requirePermission("family_research.pricing_read"),
    getFamilyResearchAdminConfig
);

router.patch(
    "/admin/pricing",

    auditAdmin(
        "admin.family_research.update_family_research_config",
        "family_research"
    ),

    authorizeRoles(Role.ADMIN),

    requirePermission("family_research.pricing_read"),

    requirePermission("family_research.pricing_update"),

    body("pricePerMember").custom((value) => {
        if (
            typeof value !== "number" ||
            !Number.isFinite(value) ||
            value < 1 ||
            Math.abs(
                value * 100 -
                Math.round(value * 100)
            ) >= 0.000001
        ) {
            throw new Error(
                "pricePerMember must be a number of at least 1 with a maximum of two decimal places"
            );
        }

        return true;
    }),

    body("isActive").custom((value) => {
        if (typeof value !== "boolean") {
            throw new Error(
                "isActive must be a boolean"
            );
        }

        return true;
    }),

    validate,

    updateFamilyResearchConfig
);

// USER / COORDINATOR
// Create family member research request
router.post("/", authorizeRoles(Role.USER, Role.COORDINATOR),
    body("relatedToMemberId")
        .isString()
        .withMessage("Related family member ID is required")
        .bail()
        .isMongoId()
        .withMessage("Invalid related family member ID"),

    body("relationshipToMember")
        .isString()
        .withMessage("Relationship to family member is required")
        .bail()
        .isIn(Object.values(FamilyLinkRelation))
        .withMessage("Invalid relationship to family member"),

    body("description")
        .optional({ nullable: true })
        .isString()
        .withMessage("Description must be a string")
        .bail()
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Description cannot exceed 2000 characters"),

    body("bookingId")
        .optional({ nullable: true })
        .isString()
        .withMessage("Booking ID must be a string")
        .bail()
        .isMongoId()
        .withMessage("Invalid booking ID"),

    validate,
    createFamilyResearchRequest,
);

// USER Create research payment order
router.post("/:requestId/payment", authorizeRoles(Role.USER), param("requestId").isMongoId().withMessage("Invalid research request ID"), validate, createFamilyResearchPayment);

// USER Verify research payment status
router.get("/:requestId/payment-status", authorizeRoles(Role.USER), param("requestId").isMongoId().withMessage("Invalid research request ID"), validate, getFamilyResearchPaymentStatus);

// USER / COORDINATOR Get authorized research requests
router.get("/my-requests", authorizeRoles(Role.USER, Role.COORDINATOR), ...researchListValidation, validate, getMyFamilyResearchRequests);

// ADMIN Get all research requests
router.get("/admin/requests", authorizeRoles(Role.ADMIN), requirePermission("family_research.read"), ...adminResearchListValidation, validate, getAdminFamilyResearchRequests);

// ADMIN Get research request details
router.get("/admin/requests/:requestId", authorizeRoles(Role.ADMIN), requirePermission("family_research.read"), param("requestId").isMongoId().withMessage("Invalid research request ID"), validate, getAdminFamilyResearchRequestById);

// USER / COORDINATOR Get research request details
router.get("/:requestId", authorizeRoles(Role.USER, Role.COORDINATOR), param("requestId").isMongoId().withMessage("Invalid research request ID"), validate, getMyFamilyResearchRequestById);

// ADMIN Complete family research request
router.patch(
    "/admin/requests/:requestId/complete", auditAdmin("admin.family_research.complete_family_research_request", "family_research", "requestId"),

    authorizeRoles(Role.ADMIN),
    requirePermission("family_research.update"),

    param("requestId").isMongoId().withMessage("Invalid research request ID"),
    body("resultMemberId").isString().withMessage("Result member ID is required").bail().isMongoId().withMessage("Invalid result member ID"),
    body("adminNotes").optional({ nullable: true }).isString().withMessage("Admin notes must be a string").bail().trim().isLength({ max: 5000 }).withMessage("Admin notes cannot exceed 5000 characters"),

    validate,

    completeFamilyResearchRequest,
);

// ADMIN: Cancel research request
router.patch(
    "/admin/requests/:requestId/cancel", auditAdmin("admin.family_research.cancel_family_research_request", "family_research", "requestId"),

    authorizeRoles(Role.ADMIN),
    requirePermission("family_research.update"),

    param("requestId").isMongoId().withMessage("Invalid research request ID",),
    body("reason").isString().withMessage("Cancellation reason is required",).bail().trim().isLength({ min: 1, max: 1000, }).withMessage("Cancellation reason must contain 1 to 1000 characters",),

    validate,

    cancelFamilyResearchRequest,
);

// ADMIN: Manually process research wallet refund
router.post(
    "/admin/requests/:requestId/refund",

    auditAdmin(
        "admin.family_research.process_refund",
        "family_research",
        "requestId"
    ),

    authorizeRoles(Role.ADMIN),

    requirePermission("family_research.refund"),

    param("requestId")
        .isMongoId()
        .withMessage("Invalid research request ID"),

    validate,

    processFamilyResearchRefund
);

export default router;