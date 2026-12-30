import { auditAdmin } from "../middleware/admin-audit.js";
import { Router } from "express";
import { body, param } from "express-validator";
import { bulkUpsertServiceComponents, replaceServiceComponents, getComponentsByServiceAndTier, updateServiceComponent, } from "../controllers/servicecomponent.controllers.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
const router = Router();
const componentEntryValidation = [
    body("components").isArray().withMessage("components must be an array"),
    body("components.*.componentId")
        .notEmpty()
        .withMessage("componentId is required")
        .isMongoId()
        .withMessage("Invalid componentId"),
    body("components.*.isRequired")
        .optional()
        .isBoolean()
        .withMessage("isRequired must be boolean")
        .toBoolean(),
    body("components.*.items").optional().isArray().withMessage("items must be an array"),
    body("components.*.items.*")
        .optional()
        .custom((value) => {
        const itemId = typeof value === "string" ? value : value?.itemId;
        if (typeof itemId !== "string" || !/^[a-f\d]{24}$/i.test(itemId)) {
            throw new Error("Invalid itemId");
        }
        return true;
    }),
];
const bulkValidation = [
    body("serviceId")
        .notEmpty()
        .withMessage("serviceId is required")
        .isMongoId()
        .withMessage("Invalid serviceId"),
    body("tierId")
        .notEmpty()
        .withMessage("tierId is required")
        .isMongoId()
        .withMessage("Invalid tierId"),
    ...componentEntryValidation,
    validate,
];
const serviceTierValidation = [
    param("serviceId").isMongoId().withMessage("Invalid serviceId"),
    param("tierId").isMongoId().withMessage("Invalid tierId"),
    validate,
];
const patchValidation = [
    body("serviceId")
        .notEmpty()
        .withMessage("serviceId is required")
        .isMongoId()
        .withMessage("Invalid serviceId"),
    body("tierId")
        .notEmpty()
        .withMessage("tierId is required")
        .isMongoId()
        .withMessage("Invalid tierId"),
    body("componentId")
        .notEmpty()
        .withMessage("componentId is required")
        .isMongoId()
        .withMessage("Invalid componentId"),
    body().custom((value) => {
        const allowedFields = ["serviceId", "tierId", "componentId", "isRequired", "items"];
        const suppliedFields = Object.keys(value ?? {});
        const invalidFields = suppliedFields.filter((field) => !allowedFields.includes(field));
        if (invalidFields.length > 0) {
            throw new Error(`Invalid update fields: ${invalidFields.join(", ")}`);
        }
        const updateFields = suppliedFields.filter((field) => !["serviceId", "tierId", "componentId"].includes(field));
        if (updateFields.length === 0) {
            throw new Error("At least one update field is required");
        }
        return true;
    }),
    body("isRequired").optional().isBoolean().withMessage("isRequired must be boolean").toBoolean(),
    body("items").optional().isArray().withMessage("items must be an array"),
    body("items.*")
        .optional()
        .custom((value) => {
        const itemId = typeof value === "string" ? value : value?.itemId;
        if (typeof itemId !== "string" || !/^[a-f\d]{24}$/i.test(itemId)) {
            throw new Error("Invalid itemId");
        }
        return true;
    }),
    validate,
];
// ADMIN - BULK UPSERT
router.post("/bulk", authenticate, auditAdmin("admin.servicecomponent.bulk_upsert_service_components", "servicecomponent"), authorizeRoles(Role.ADMIN), requirePermission("service_component.upsert"), bulkValidation, bulkUpsertServiceComponents);
// ADMIN - REPLACE
router.put("/replace", authenticate, auditAdmin("admin.servicecomponent.replace_service_components", "servicecomponent"), authorizeRoles(Role.ADMIN), requirePermission("service_component.replace"), bulkValidation, replaceServiceComponents);
// ADMIN - UPDATE SINGLE MAPPING
router.patch("/", authenticate, auditAdmin("admin.servicecomponent.update_service_component", "servicecomponent"), authorizeRoles(Role.ADMIN), requirePermission("service_component.update"), patchValidation, updateServiceComponent);
// ADMIN - DYNAMIC SERVICE / TIER LOOKUP
// Keep dynamic route last.
router.get("/:serviceId/:tierId", authenticate, authorizeRoles(Role.ADMIN), requirePermission("service_component.read"), serviceTierValidation, getComponentsByServiceAndTier);
export default router;
//# sourceMappingURL=servicecomponent.routes.js.map