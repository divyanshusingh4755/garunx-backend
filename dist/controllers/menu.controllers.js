import { MenuConfig } from "../models/menu-config.model.js";
import { DEFAULT_MENUS } from "../config/menu-defaults.js";
import { CAPABILITIES } from "../config/rbac-capabilities.js";
import { AuthorizationService } from "../services/authorization.service.js";
const paths = new Set(DEFAULT_MENUS.flatMap((m) => (m.path ? [m.path] : [])));
const icons = new Set(DEFAULT_MENUS.map((m) => m.icon));
export async function getMenus(req, res) {
    try {
        const access = await AuthorizationService.effective(req.user.userId);
        if (!access) {
            res.status(403).json({ success: false });
            return;
        }
        const doc = await MenuConfig.findOne({ key: "admin" }).lean();
        res.set("Cache-Control", "no-store").json({ success: true, data: doc?.items ?? DEFAULT_MENUS });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ success: false, message: "Unable to load menus" });
    }
}
export async function saveMenus(req, res) {
    try {
        const input = req.body?.items;
        if (!Array.isArray(input) || input.length > 100)
            throw new Error("Invalid menu list");
        const ids = new Set();
        const usedPaths = new Set();
        const items = input.map((m) => {
            if (!m ||
                typeof m.id !== "string" ||
                !m.id.trim() ||
                m.id.length > 150 ||
                ids.has(m.id) ||
                typeof m.name !== "string" ||
                !m.name.trim() ||
                m.name.length > 80 ||
                !icons.has(m.icon) ||
                !(m.path === null || paths.has(m.path)) ||
                !(m.parentId === null || typeof m.parentId === "string") ||
                !Number.isInteger(m.order) ||
                m.order < 0 ||
                m.order > 10000 ||
                typeof m.enabled !== "boolean" ||
                !Array.isArray(m.capabilities) ||
                m.capabilities.length > 30 ||
                m.capabilities.some((c) => !CAPABILITIES.includes(c)))
                throw new Error("Invalid menu item");
            ids.add(m.id);
            if (m.path) {
                if (usedPaths.has(m.path))
                    throw new Error("Duplicate destination");
                usedPaths.add(m.path);
            }
            return {
                id: m.id,
                name: m.name.trim(),
                icon: m.icon,
                path: m.path,
                parentId: m.parentId,
                order: m.order,
                enabled: m.enabled,
                capabilities: [...new Set(m.capabilities)],
            };
        });
        for (const m of items) {
            if (m.path === null && m.parentId !== null)
                throw new Error("Nested groups are not supported");
            if (m.parentId !== null &&
                !items.some((p) => p.id === m.parentId && p.path === null && p.parentId === null))
                throw new Error("Invalid parent group");
        }
        const recovery = items.find((m) => m.path === "/rbac/permissions");
        if (!recovery ||
            !recovery.enabled ||
            recovery.capabilities.length ||
            (recovery.parentId !== null &&
                !items.some((p) => p.id === recovery.parentId && p.enabled && p.capabilities.length === 0)))
            throw new Error("Keep Permissions accessible for recovery");
        await MenuConfig.findOneAndUpdate({ key: "admin" }, { $set: { items, updatedBy: req.user.userId } }, { upsert: true, new: true });
        res.json({ success: true, data: items });
    }
    catch (e) {
        res
            .status(400)
            .json({ success: false, message: e instanceof Error ? e.message : "Unable to save menus" });
    }
}
//# sourceMappingURL=menu.controllers.js.map