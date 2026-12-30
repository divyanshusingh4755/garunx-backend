import { Router } from "express";
import rateLimit from "express-rate-limit";
import { query, param } from "express-validator";
import {
  getHomepage,
  updateHomepage,
  getAdminHomepage,
  getHomepageSection,
  updateHomepageSection,
  createHomepageEnquiry,
  getHomepageEnquiries,
  getHomepageEnquiry,
  updateHomepageEnquiryStatus,
} from "../controllers/homepage.controllers.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { auditAdmin } from "../middleware/admin-audit.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
import { homepageEnquiryValidators } from "../utils/homepage-enquiry-validation.js";
import { HOMEPAGE_ENQUIRY_STATUSES } from "../models/homepage.model.js";

const router = Router();
const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again later." },
});

router.get("/", getHomepage);
router.put(
  "/",
  authenticate,
  auditAdmin("admin.homepage.update", "homepage"),
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.update"),
  updateHomepage,
);

router.get(
  "/admin",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.read"),
  getAdminHomepage,
);
router.get(
  "/admin/sections/:section",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.read"),
  getHomepageSection,
);
router.put(
  "/admin/sections/:section",
  authenticate,
  auditAdmin("admin.homepage.section.update", "homepage"),
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.update"),
  updateHomepageSection,
);

router.post(
  "/enquiries",
  enquiryLimiter,
  ...homepageEnquiryValidators,
  validate,
  createHomepageEnquiry,
);
router.get(
  "/enquiries",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("user_query.read"),
  auditAdmin("admin.homepage.enquiries.read", "homepage"),
  query("page").optional().isString().bail().isInt({ min: 1, max: 10000 }),
  query("limit").optional().isString().bail().isInt({ min: 1, max: 100 }),
  query("status")
    .optional()
    .isString()
    .isIn([...HOMEPAGE_ENQUIRY_STATUSES]),
  query("search").optional().isString().trim().isLength({ max: 100 }),
  validate,
  getHomepageEnquiries,
);
router.get(
  "/enquiries/:enquiryId",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("user_query.read"),
  auditAdmin("admin.homepage.enquiry.read", "homepageEnquiry", "enquiryId"),
  param("enquiryId").isMongoId(),
  validate,
  getHomepageEnquiry,
);
router.patch(
  "/enquiries/:enquiryId/status",
  authenticate,
  auditAdmin("admin.homepage.enquiry.status", "homepageEnquiry", "enquiryId"),
  authorizeRoles(Role.ADMIN),
  requirePermission("user_query.read"),
  requirePermission("user_query.status"),
  param("enquiryId").isMongoId(),
  validate,
  updateHomepageEnquiryStatus,
);

export default router;
