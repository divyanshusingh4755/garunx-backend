import { AuthorizationCacheService } from "../services/authorization-cache.service.js";
// Rotate only after a successful HTTP mutation. Not a security boundary.
export const invalidateAuthorizationShadow = (req, res, next) => {
    if (req.user?.role === "ADMIN") {
        res.once("finish", () => {
            if (res.statusCode >= 200 && res.statusCode < 300)
                AuthorizationCacheService.invalidate();
        });
    }
    next();
};
//# sourceMappingURL=authorization-invalidation.js.map