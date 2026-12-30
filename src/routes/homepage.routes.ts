import { homepageImageUpload } from "../middleware/homepageImageUpload.js";
import { uploadHomepageMedia } from "../controllers/homepage-media.controllers.js";
import {
  getFeatured,
  getFeaturedAdmin,
  updateFeatured,
} from "../controllers/homepage-featured.controllers.js";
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

import {
  getHomepageCities,
  getAdminHomepageCities,
  updateHomepageCities,
} from "../controllers/homepage-cities.controllers.js";

import {
  getHomepageSocial,
  getAdminHomepageSocial,
  updateHomepageSocial,
} from "../controllers/homepage-social.controllers.js";

const router = Router();
router.get("/featured", getFeatured);
router.get(
  "/admin/featured",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.read"),
  getFeaturedAdmin,
);
router.put(
  "/admin/featured",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.update"),
  auditAdmin("admin.homepage.featured.update", "homepage"),
  updateFeatured,
);

router.post(
  "/admin/media",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.update"),
  auditAdmin("admin.homepage.media.upload", "homepage"),
  homepageImageUpload.single("image"),
  uploadHomepageMedia,
);

const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again later." },
});

router.get("/social", getHomepageSocial);
router.get(
  "/admin/social",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.read"),
  getAdminHomepageSocial,
);
router.put(
  "/admin/social",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.update"),
  auditAdmin("admin.homepage.social.update", "homepage"),
  updateHomepageSocial,
);

router.get("/cities", getHomepageCities);
router.get(
  "/admin/cities",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.read"),
  getAdminHomepageCities,
);
router.put(
  "/admin/cities",
  authenticate,
  authorizeRoles(Role.ADMIN),
  requirePermission("branding.update"),
  auditAdmin("admin.homepage.cities.update", "homepage"),
  updateHomepageCities,
);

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
