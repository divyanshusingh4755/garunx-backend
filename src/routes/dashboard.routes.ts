import { Router } from "express";

import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { Role } from "../types/rbac.js";

import {
  getDashboardActions,
  getDashboardCatalogueAnalytics,
  getDashboardBookingAnalytics,
  getDashboardCoordinatorAnalytics,
  getDashboardEngagementAnalytics,
  getDashboardFamilyAnalytics,
  getDashboardRecentActivity,
  getDashboardSummary,
} from "../controllers/dashboard.controllers.js";
import { requirePermission } from "../middleware/rbac.js";

const router = Router();

router.get("/summary", authenticate, authorizeRoles(Role.ADMIN), getDashboardSummary);
router.get(
  "/bookings",

  authenticate,

  authorizeRoles(Role.ADMIN),

  requirePermission("booking.read"),

  getDashboardBookingAnalytics,
);

router.get("/actions", authenticate, authorizeRoles(Role.ADMIN), getDashboardActions);

router.get(
  "/coordinators",

  authenticate,

  authorizeRoles(Role.ADMIN),

  requirePermission("coordinator.read"),

  getDashboardCoordinatorAnalytics,
);

router.get(
  "/family",

  authenticate,

  authorizeRoles(Role.ADMIN),

  getDashboardFamilyAnalytics,
);

router.get("/activity", authenticate, authorizeRoles(Role.ADMIN), getDashboardRecentActivity);

router.get(
  "/engagement",
  authenticate,
  authorizeRoles(Role.ADMIN),
  getDashboardEngagementAnalytics,
);

router.get("/catalogue", authenticate, authorizeRoles(Role.ADMIN), getDashboardCatalogueAnalytics);

export default router;
