import { Role } from "../types/rbac.js";
import { AuthorizationService } from "../services/authorization.service.js";
export const requirePermission = (capability) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                res.status(401).json({ success: false, message: "Authentication required" });
                return;
            }
            if (req.user.role !== Role.ADMIN) {
                res.status(403).json({ success: false, message: "Admin access required" });
                return;
            }
            const access = await AuthorizationService.resolve(req.user.userId);
            if (!access || !(await AuthorizationService.allows(access, capability))) {
                res
                    .status(403)
                    .json({ success: false, message: "Access denied. Missing required permission" });
                return;
            }
            next();
        }
        catch (error) {
            console.error("RBAC authorization failed:", error);
            res.status(500).json({ success: false, message: "Unable to verify access permission" });
        }
    };
};
export const authorize = requirePermission;
//# sourceMappingURL=rbac.js.map