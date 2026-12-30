import { invalidateAuthorizationShadow } from "../middleware/authorization-invalidation.js";
import { listAuditLogs, getAuditLog, exportAuditLogs, } from "../controllers/audit-log.controllers.js";
import { auditRbac } from "../middleware/rbac-audit.js";
import { getMenus, saveMenus } from "../controllers/menu.controllers.js";
import { getMyAccess, listPolicies, updatePolicy, } from "../controllers/authorization.controllers.js";
import { Router } from "express";
import { body, param, query } from "express-validator";
import { authenticate } from "../middleware/authenticate.js";
import { addRolePermissions, assignUserRoles, createPermission, createRole, exportRolesCsv, getPermissionById, getPermissions, getRoleById, getRoles, getUserAccess, removeAllUserRoles, removeRolePermission, removeUserRole, updatePermission, updatePermissionStatus, updateRole, updateRoleStatus, } from "../controllers/rbac.controllers.js";
import { requirePermission } from "../middleware/rbac.js";
import { validate } from "../utils/validate.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";
const createPermissionValidator = [
    body("name")
        .trim()
        .notEmpty()
        .withMessage("Permission name is required")
        .isLength({ min: 2, max: 100 })
        .withMessage("Permission name must be between 2 and 100 characters"),
    body("key")
        .trim()
        .notEmpty()
        .withMessage("Permission key is required")
        .matches(/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/)
        .withMessage("Permission key must follow dot-separated module.action format, e.g. booking.refund"),
    body("module")
        .trim()
        .notEmpty()
        .withMessage("Permission module is required")
        .matches(/^[a-z][a-z0-9_-]*$/)
        .withMessage("Permission module can contain lowercase letters, numbers, hyphens and underscores"),
    body("description")
        .optional()
        .trim()
        .isLength({ max: 500 })
        .withMessage("Description cannot exceed 500 characters"),
    validate,
];
const getPermissionByIdValidator = [param("id").isMongoId().withMessage("Invalid permission ID")];
const getPermissionsValidator = [
    query("module")
        .optional()
        .trim()
        .matches(/^[a-z][a-z0-9_-]*$/)
        .withMessage("Invalid module"),
    query("isActive").optional().isBoolean().withMessage("isActive must be true or false"),
    query("page").optional().isInt({ min: 1 }).withMessage("page must be greater than 0"),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("limit must be between 1 and 100"),
    validate,
];
const updatePermissionValidator = [
    param("id").isMongoId().withMessage("Invalid permission ID"),
    body("name")
        .optional()
        .trim()
        .notEmpty()
        .withMessage("Permission name cannot be empty")
        .isLength({ min: 2, max: 100 })
        .withMessage("Permission name must be between 2 and 100 characters"),
    body("key")
        .optional()
        .trim()
        .matches(/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/)
        .withMessage("Permission key must follow dot-separated module.action format, e.g. booking.refund"),
    body("module")
        .optional()
        .trim()
        .matches(/^[a-z][a-z0-9_-]*$/)
        .withMessage("Invalid permission module"),
    body("description")
        .optional()
        .trim()
        .isLength({ max: 500 })
        .withMessage("Description cannot exceed 500 characters"),
    validate,
];
const updatePermissionStatusValidator = [
    param("id").isMongoId().withMessage("Invalid permission ID"),
    body("isActive")
        .exists()
        .withMessage("isActive is required")
        .isBoolean()
        .withMessage("isActive must be true or false")
        .toBoolean(),
    validate,
];
const createRoleValidator = [
    body("name")
        .trim()
        .notEmpty()
        .withMessage("Role name is required")
        .isLength({ min: 2, max: 100 })
        .withMessage("Role name must be between 2 and 100 characters"),
    body("key")
        .trim()
        .notEmpty()
        .withMessage("Role key is required")
        .matches(/^[A-Z][A-Z0-9_]*$/)
        .withMessage("Role key must contain only uppercase letters, numbers and underscores"),
    body("description")
        .optional()
        .trim()
        .isLength({ max: 500 })
        .withMessage("Description cannot exceed 500 characters"),
    body("permissions").optional().isArray({ max: 1000 }).withMessage("permissions must be an array"),
    body("permissions.*")
        .optional()
        .isMongoId()
        .withMessage("Each permission must be a valid permission ID"),
    validate,
];
const getRolesValidator = [
    query("isActive").optional().isBoolean().withMessage("isActive must be true or false"),
    query("page").optional().isInt({ min: 1 }).withMessage("page must be greater than 0"),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("limit must be between 1 and 100"),
    validate,
];
const getRoleByIdValidator = [param("id").isMongoId().withMessage("Invalid role ID"), validate];
const updateRoleValidator = [
    param("id").isMongoId().withMessage("Invalid role ID"),
    body("name")
        .optional()
        .trim()
        .notEmpty()
        .withMessage("Role name cannot be empty")
        .isLength({ min: 2, max: 100 })
        .withMessage("Role name must be between 2 and 100 characters"),
    body("key")
        .optional()
        .trim()
        .matches(/^[A-Z][A-Z0-9_]*$/)
        .withMessage("Role key must contain only uppercase letters, numbers and underscores"),
    body("description")
        .optional()
        .trim()
        .isLength({ max: 500 })
        .withMessage("Description cannot exceed 500 characters"),
    validate,
];
const updateRoleStatusValidator = [
    param("id").isMongoId().withMessage("Invalid role ID"),
    body("isActive")
        .exists()
        .withMessage("isActive is required")
        .isBoolean()
        .withMessage("isActive must be true or false")
        .toBoolean(),
    validate,
];
const addRolePermissionsValidator = [
    param("id").isMongoId().withMessage("Invalid role ID"),
    body("permissions")
        .isArray({ min: 1, max: 1000 })
        .withMessage("permissions must be a non-empty array"),
    body("permissions.*").isMongoId().withMessage("Each permission must be a valid permission ID"),
    validate,
];
const removeRolePermissionValidator = [
    param("id").isMongoId().withMessage("Invalid role ID"),
    param("permissionId").isMongoId().withMessage("Invalid permission ID"),
    validate,
];
const assignUserRolesValidator = [
    param("userId").isMongoId().withMessage("Invalid user ID"),
    body("roleIds").isArray({ min: 1, max: 100 }).withMessage("roleIds must be a non-empty array"),
    body("roleIds.*").isMongoId().withMessage("Each roleId must be a valid role ID"),
    validate,
];
const removeAllUserRolesValidator = [
    param("userId").isMongoId().withMessage("Invalid user ID"),
    validate,
];
const removeUserRoleValidator = [
    param("userId").isMongoId().withMessage("Invalid user ID"),
    param("roleId").isMongoId().withMessage("Invalid role ID"),
    validate,
];
const getUserAccessValidator = [
    param("userId").isMongoId().withMessage("Invalid user ID"),
    validate,
];
const exportRolesValidator = [
    body("roleIds")
        .isArray({ min: 1, max: 100 })
        .withMessage("roleIds must be a non-empty array with maximum 100 roles"),
    body("roleIds.*").isMongoId().withMessage("Each roleId must be a valid role ID"),
    validate,
];
const router = Router();
router.get("/audit-logs", authenticate, requirePermission("audit.read"), [
    query("page").optional().isInt({ min: 1, max: 10000 }),
    query("limit").optional().isInt({ min: 1, max: 100 }),
    query("actorId").optional().isMongoId(),
    query("actorRole").optional().isIn(["ADMIN", "USER", "COORDINATOR", "SYSTEM"]),
    query("outcome").optional().isIn(["SUCCESS", "DENIED", "FAILURE"]),
    query("category").optional().isIn(["admin", "rbac", "finance", "security"]),
    query("action")
        .optional()
        .isString()
        .matches(/^[a-zA-Z0-9_.:-]{1,100}$/),
    query("resourceType")
        .optional()
        .isString()
        .matches(/^[a-zA-Z0-9_.:-]{1,80}$/),
    optionalSearchValidation("search", 100),
    query("from")
        .optional()
        .isString()
        .matches(/^\d{4}-\d{2}-\d{2}$/)
        .isISO8601({ strict: true }),
    query("to")
        .optional()
        .isString()
        .matches(/^\d{4}-\d{2}-\d{2}$/)
        .isISO8601({ strict: true }),
    validate,
], listAuditLogs);
router.post("/audit-logs/export", authenticate, auditRbac("rbac.audit.export", "AuditLog"), requirePermission("audit.read"), requirePermission("audit.export"), [body("ids").isArray({ min: 1, max: 100 }), body("ids.*").isMongoId(), validate], exportAuditLogs);
router.get("/audit-logs/:id", authenticate, requirePermission("audit.read"), [param("id").isMongoId(), validate], getAuditLog);
router.get("/menus", authenticate, getMenus);
router.put("/menus", authenticate, auditRbac("rbac.menu.update", "MenuConfig"), requirePermission("rbac.manage"), saveMenus);
router.get("/me/access", authenticate, getMyAccess);
router.get("/policies", authenticate, requirePermission("rbac.manage"), listPolicies);
router.put("/policies/:capability", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.policy.update", "AuthorizationPolicy", "capability"), requirePermission("rbac.manage"), updatePolicy);
// ROLES - COLLECTION / STATIC ROUTES
router.post("/roles", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.role.create", "Role"), requirePermission("rbac.manage"), createRoleValidator, createRole);
router.post("/roles/export", authenticate, auditRbac("rbac.role.export", "Role"), requirePermission("rbac.read"), requirePermission("rbac.role_export"), exportRolesValidator, exportRolesCsv);
router.get("/roles", authenticate, requirePermission("rbac.read"), getRolesValidator, getRoles);
// PERMISSIONS - COLLECTION / STATIC ROUTES
router.post("/permissions", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.permission.create", "Permission"), requirePermission("rbac.manage"), createPermissionValidator, createPermission);
router.get("/permissions", authenticate, requirePermission("rbac.read"), getPermissionsValidator, getPermissions);
// USERS - RBAC ACCESS / ROLE MANAGEMENT
router.get("/users/:userId/access", authenticate, requirePermission("rbac.read"), getUserAccessValidator, getUserAccess);
router.put("/users/:userId/roles", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.user.roles.assign", "User", "userId"), requirePermission("rbac.manage"), assignUserRolesValidator, assignUserRoles);
router.delete("/users/:userId/roles/:roleId", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.user.role.remove", "User", "userId"), requirePermission("rbac.manage"), removeUserRoleValidator, removeUserRole);
router.delete("/users/:userId/roles", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.user.roles.remove_all", "User", "userId"), requirePermission("rbac.manage"), removeAllUserRolesValidator, removeAllUserRoles);
// ROLES - SPECIFIC NESTED ACTIONS
router.post("/roles/:id/permissions", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.role.permissions.add", "Role", "id"), requirePermission("rbac.manage"), addRolePermissionsValidator, addRolePermissions);
router.delete("/roles/:id/permissions/:permissionId", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.role.permission.remove", "Role", "id"), requirePermission("rbac.manage"), removeRolePermissionValidator, removeRolePermission);
router.patch("/roles/:id/status", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.role.status", "Role", "id"), requirePermission("rbac.manage"), updateRoleStatusValidator, updateRoleStatus);
// PERMISSIONS - SPECIFIC ACTIONS
router.patch("/permissions/:id/status", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.permission.status", "Permission", "id"), requirePermission("rbac.manage"), updatePermissionStatusValidator, updatePermissionStatus);
// ROLES - GENERIC ID ROUTES
router.get("/roles/:id", authenticate, requirePermission("rbac.read"), getRoleByIdValidator, getRoleById);
router.patch("/roles/:id", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.role.update", "Role", "id"), requirePermission("rbac.manage"), updateRoleValidator, updateRole);
// PERMISSIONS - GENERIC ID ROUTES
router.get("/permissions/:id", authenticate, requirePermission("rbac.read"), getPermissionByIdValidator, getPermissionById);
router.patch("/permissions/:id", authenticate, invalidateAuthorizationShadow, auditRbac("rbac.permission.update", "Permission", "id"), requirePermission("rbac.manage"), updatePermissionValidator, updatePermission);
export default router;
//# sourceMappingURL=rbac.routes.js.map