import { DashboardService } from "../services/dashboard.service.js";
import { AuthorizationService } from "../services/authorization.service.js";
import { Role } from "../types/rbac.js";
import { DashboardBookingService, } from "../services/dashboard-booking.service.js";
import { DashboardActionsService } from "../services/dashboard-actions.service.js";
import { DashboardCoordinatorService } from "../services/dashboard-coordinator.service.js";
import { DashboardFamilyService } from "../services/dashboard-family.service.js";
import { DashboardActivityService } from "../services/dashboard-activity.service.js";
import { DashboardEngagementService } from "../services/dashboard-engagement.service.js";
import { DashboardCatalogueService, CATALOGUE_CAPABILITIES, } from "../services/dashboard-catalogue.service.js";
const SUMMARY_CAPABILITIES = [
    "user.read",
    "coordinator.read",
    "booking.read",
    "family_research.read",
    "family_tree.read_any",
    "user_query.read",
    "review.read_all",
];
export const getDashboardSummary = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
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
        const access = await AuthorizationService.effective(req.user.userId);
        if (!access) {
            res.status(403).json({
                success: false,
                message: "Access denied",
            });
            return;
        }
        const capabilities = new Set(access.capabilities);
        const hasDashboardAccess = SUMMARY_CAPABILITIES.some((capability) => capabilities.has(capability));
        if (!hasDashboardAccess) {
            res.status(403).json({
                success: false,
                message: "No dashboard permissions assigned",
            });
            return;
        }
        const data = await DashboardService.getSummary(req.user.userId, capabilities);
        res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            data,
        });
    }
    catch (error) {
        console.error("Dashboard summary failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load dashboard summary",
        });
    }
};
const MAX_BUCKETS = 31;
const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;
function parseAnalyticsDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
        return null;
    }
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
        return null;
    }
    return date;
}
function parseAnalyticsBuckets(raw) {
    if (typeof raw !== "string" || raw.length > 12000) {
        return null;
    }
    let input;
    try {
        input = JSON.parse(raw);
    }
    catch {
        return null;
    }
    if (!Array.isArray(input) || input.length === 0 || input.length > MAX_BUCKETS) {
        return null;
    }
    const buckets = [];
    for (const item of input) {
        if (!item ||
            typeof item !== "object" ||
            typeof item.label !== "string" ||
            !item.label.trim() ||
            item.label.length > 40) {
            return null;
        }
        const fromDate = parseAnalyticsDate(item.fromDate);
        const toDate = parseAnalyticsDate(item.toDate);
        if (!fromDate || !toDate || fromDate.getTime() > toDate.getTime()) {
            return null;
        }
        const previous = buckets[buckets.length - 1];
        // Buckets must be chronological,
        // contiguous and non-overlapping.
        if (previous && fromDate.getTime() !== previous.toDate.getTime() + 1) {
            return null;
        }
        buckets.push({
            label: item.label.trim(),
            fromDate,
            toDate,
        });
    }
    const first = buckets[0];
    const last = buckets[buckets.length - 1];
    if (last.toDate.getTime() - first.fromDate.getTime() + 1 > MAX_RANGE_MS) {
        return null;
    }
    return buckets;
}
export const getDashboardBookingAnalytics = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        const buckets = parseAnalyticsBuckets(req.query.buckets);
        if (!buckets) {
            res.status(400).json({
                success: false,
                message: "Invalid booking analytics date range",
            });
            return;
        }
        const data = await DashboardBookingService.getAnalytics(buckets);
        res.status(200).json({
            success: true,
            generatedAt: new Date().toISOString(),
            data,
        });
    }
    catch (error) {
        console.error("Dashboard booking analytics failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load booking analytics",
        });
    }
};
export const getDashboardActions = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        if (!req.user) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }
        const result = await DashboardActionsService.getActions(req.user.userId);
        if (!result) {
            res.status(403).json({
                success: false,
                message: "Access denied",
            });
            return;
        }
        res.status(200).json({
            success: true,
            generatedAt: result.generatedAt,
            data: result.actions,
        });
    }
    catch (error) {
        console.error("Dashboard actions failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load dashboard actions",
        });
    }
};
export const getDashboardCoordinatorAnalytics = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        if (!req.user) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }
        const data = await DashboardCoordinatorService.getAnalytics(req.user.userId);
        if (!data) {
            res.status(403).json({
                success: false,
                message: "Access denied",
            });
            return;
        }
        res.status(200).json({
            success: true,
            data,
        });
    }
    catch (error) {
        console.error("Coordinator analytics failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load coordinator analytics",
        });
    }
};
export const getDashboardFamilyAnalytics = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        if (!req.user) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }
        const data = await DashboardFamilyService.getAnalytics(req.user.userId);
        if (!data) {
            res.status(403).json({
                success: false,
                message: "Access denied",
            });
            return;
        }
        res.status(200).json({
            success: true,
            data,
        });
    }
    catch (error) {
        console.error("Family dashboard analytics failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load family analytics",
        });
    }
};
export const getDashboardRecentActivity = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        if (!req.user?.userId) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }
        const data = await DashboardActivityService.getActivity(req.user.userId);
        if (!data) {
            res.status(403).json({
                success: false,
                message: "Access denied",
            });
            return;
        }
        res.status(200).json({
            success: true,
            data,
        });
    }
    catch (error) {
        console.error("Dashboard recent activity failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load recent activity",
        });
    }
};
export const getDashboardEngagementAnalytics = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        if (!req.user?.userId) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }
        const data = await DashboardEngagementService.getAnalytics(req.user.userId);
        if (!data) {
            res.status(403).json({
                success: false,
                message: "Access denied",
            });
            return;
        }
        res.status(200).json({
            success: true,
            data,
        });
    }
    catch (error) {
        console.error("Dashboard engagement analytics failed:", error);
        res.status(500).json({
            success: false,
            message: "Unable to load engagement analytics",
        });
    }
};
export const getDashboardCatalogueAnalytics = async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
        if (!req.user?.userId) {
            res.status(401).json({ success: false, message: "Authentication required" });
            return;
        }
        const access = await AuthorizationService.effective(req.user.userId);
        const capabilities = new Set(access?.capabilities ?? []);
        if (!access || !CATALOGUE_CAPABILITIES.some((capability) => capabilities.has(capability))) {
            res.status(403).json({ success: false, message: "Access denied" });
            return;
        }
        const data = await DashboardCatalogueService.getAnalytics(capabilities);
        res.status(200).json({ success: true, generatedAt: new Date().toISOString(), data });
    }
    catch (error) {
        console.error("Dashboard catalogue analytics failed:", error);
        res.status(500).json({ success: false, message: "Unable to load catalogue analytics" });
    }
};
//# sourceMappingURL=dashboard.controllers.js.map