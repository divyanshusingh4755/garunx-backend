import { Types } from "mongoose";
import { HomepageCities } from "../models/homepage-cities.model.js";
import { City } from "../models/city.model.js";
const SELECT = "name description image isActive country";
export async function getHomepageCities(_req, res, next) {
    try {
        const selection = await HomepageCities.findById("homepage-cities").lean();
        if (!selection?.items?.length)
            return res.json({ success: true, data: { items: [] } });
        const ids = selection.items.map((item) => item.cityId);
        const cities = await City.find({ _id: { $in: ids }, isActive: true })
            .select(SELECT)
            .lean();
        const lookup = new Map(cities.map((city) => [String(city._id), city]));
        const items = selection.items.flatMap((entry) => {
            const city = lookup.get(String(entry.cityId));
            if (!city)
                return [];
            return [
                {
                    id: String(city._id),
                    title: city.name,
                    description: city.description || "",
                    imageUrl: city.image || "",
                    imageAlt: city.name,
                    tags: entry.tags || [],
                    action: { label: entry.actionLabel || "", href: entry.actionHref || "" },
                },
            ];
        });
        res.set("Cache-Control", "no-cache");
        res.json({ success: true, data: { items } });
    }
    catch (error) {
        next(error);
    }
}
export async function getAdminHomepageCities(_req, res, next) {
    try {
        const selection = await HomepageCities.findById("homepage-cities").lean();
        res.json({
            success: true,
            data: { items: selection?.items || [], updatedAt: selection?.updatedAt || null },
        });
    }
    catch (error) {
        next(error);
    }
}
export async function updateHomepageCities(req, res, next) {
    try {
        const { items } = req.body ?? {};
        if (!Array.isArray(items) || items.length > 20)
            return res
                .status(400)
                .json({ success: false, message: "items must be an array of up to 20 cities" });
        const ids = new Set();
        for (const item of items) {
            if (!item ||
                typeof item !== "object" ||
                !Types.ObjectId.isValid(item.cityId) ||
                !Array.isArray(item.tags) ||
                item.tags.length > 10 ||
                item.tags.some((tag) => typeof tag !== "string" || tag.length > 80) ||
                (item.actionLabel !== undefined &&
                    (typeof item.actionLabel !== "string" || item.actionLabel.length > 60)) ||
                (item.actionHref !== undefined &&
                    (typeof item.actionHref !== "string" ||
                        item.actionHref.length > 300 ||
                        (item.actionHref !== "" &&
                            !/^(#[a-zA-Z0-9_-]+|\/(?!\/)[^\s\\\u0000-\u001f\u007f]*)$/.test(item.actionHref))))) {
                return res.status(400).json({ success: false, message: "Invalid city selection" });
            }
            const id = String(item.cityId);
            if (ids.has(id))
                return res.status(400).json({ success: false, message: "Duplicate city selection" });
            ids.add(id);
        }
        const count = await City.countDocuments({ _id: { $in: [...ids] }, isActive: true });
        if (count !== ids.size)
            return res
                .status(400)
                .json({ success: false, message: "Select existing active cities only" });
        const updated = await HomepageCities.findByIdAndUpdate("homepage-cities", {
            $set: {
                items: items.map(({ cityId, tags, actionLabel, actionHref }) => ({
                    cityId,
                    tags,
                    actionLabel: actionLabel || "",
                    actionHref: actionHref || "",
                })),
                updatedBy: req.user.userId,
            },
        }, { new: true, upsert: true, runValidators: true });
        res.json({ success: true, data: { items: updated.items, updatedAt: updated.updatedAt } });
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=homepage-cities.controllers.js.map