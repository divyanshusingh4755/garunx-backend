import { AuthorizationService, defaultPolicy } from "../services/authorization.service.js";
import { AuthorizationPolicy } from "../models/authorization-policy.model.js";
import { Permission } from "../models/permission.model.js";
import { CAPABILITIES, isCapability, isProtectedCapability } from "../config/rbac-capabilities.js";
import { Role } from "../types/rbac.js";
export async function getMyAccess(req, res) {
    try {
        const access = req.user?.role === Role.ADMIN ? await AuthorizationService.effective(req.user.userId) : null;
        if (!access) {
            res.status(403).json({ success: false, message: "Admin access required" });
            return;
        }
        res.set("Cache-Control", "no-store").json({ success: true, data: access });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to resolve access" });
    }
}
export async function listPolicies(_req, res) {
    try {
        const rows = await AuthorizationPolicy.find().lean();
        const map = new Map(rows.map((p) => [p.capability, p]));
        res.json({
            success: true,
            data: CAPABILITIES.map((c) => ({
                ...(map.get(c) ?? defaultPolicy(c)),
                isProtected: isProtectedCapability(c),
                isDefault: !map.has(c),
            })),
        });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to load policies" });
    }
}
export async function updatePolicy(req, res) {
    try {
        const capability = String(req.params.capability);
        const { requiredPermissions, matchType, isActive } = req.body ?? {};
        if (!isCapability(capability) ||
            isProtectedCapability(capability) ||
            !Array.isArray(requiredPermissions) ||
            requiredPermissions.length < 1 ||
            requiredPermissions.length > 100 ||
            requiredPermissions.some((p) => typeof p !== "string" || !/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/.test(p)) ||
            !["ANY", "ALL"].includes(matchType) ||
            typeof isActive !== "boolean") {
            res
                .status(400)
                .json({ success: false, message: "Invalid or protected authorization policy" });
            return;
        }
        const keys = [...new Set(requiredPermissions)];
        if (keys.some((key) => isProtectedCapability(key))) {
            res.status(400).json({
                success: false,
                message: "Protected permissions cannot be used in ordinary authorization policies",
            });
            return;
        }
        if ((await Permission.countDocuments({ key: { $in: keys }, isActive: true })) !== keys.length) {
            res.status(400).json({ success: false, message: "Unknown or inactive permission" });
            return;
        }
        const data = await AuthorizationPolicy.findOneAndUpdate({ capability }, { $set: { requiredPermissions: keys, matchType, isActive, updatedBy: req.user.userId } }, { upsert: true, new: true, runValidators: true });
        res.json({ success: true, data });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to update policy" });
    }
}
//# sourceMappingURL=authorization.controllers.js.map