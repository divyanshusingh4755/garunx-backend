import { Router } from "express";
import rateLimit from "express-rate-limit";
import { query } from "express-validator";
import {
  getHomepage,
  updateHomepage,
  createHomepageEnquiry,
  getHomepageEnquiries,
} from "../controllers/homepage.controllers.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { auditAdmin } from "../middleware/admin-audit.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
import { homepageEnquiryValidators } from "../utils/homepage-enquiry-validation.js";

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
  query("page").optional().isInt({ min: 1, max: 10000 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),
  validate,
  getHomepageEnquiries,
);

export default router;
