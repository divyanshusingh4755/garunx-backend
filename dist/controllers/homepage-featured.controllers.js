import { Types } from "mongoose";
import { HomepageFeatured } from "../models/homepage-featured.model.js";
import { Service } from "../models/service.model.js";
import { Package } from "../models/package.model.js";
const KEY = "homepage-featured";
const publicFields = "name shortDescription thumbnailImage bannerImage startingPrice";
async function selections() {
    const doc = await HomepageFeatured.findById(KEY).lean();
    return { serviceIds: doc?.serviceIds ?? [], packageIds: doc?.packageIds ?? [] };
}
export async function getFeatured(req, res, next) {
    try {
        const { serviceIds, packageIds } = await selections();
        const [services, packages] = await Promise.all([
            Service.find({ _id: { $in: serviceIds }, isActive: true, isComplete: true })
                .select(publicFields)
                .lean(),
            Package.find({ _id: { $in: packageIds }, isActive: true, isComplete: true })
                .select(publicFields)
                .lean(),
        ]);
        const order = (ids, items) => {
            const byId = new Map(items.map((item) => [String(item._id), item]));
            return ids.map((id) => byId.get(String(id))).filter(Boolean);
        };
        res.set("Cache-Control", "no-cache");
        res.json({
            success: true,
            data: { services: order(serviceIds, services), packages: order(packageIds, packages) },
        });
    }
    catch (error) {
        next(error);
    }
}
export async function getFeaturedAdmin(req, res, next) {
    try {
        res.json({ success: true, data: await selections() });
    }
    catch (error) {
        next(error);
    }
}
export async function updateFeatured(req, res, next) {
    try {
        const { serviceIds, packageIds } = req.body ?? {};
        const valid = (ids) => Array.isArray(ids) &&
            ids.length <= 20 &&
            ids.every((id) => typeof id === "string" && Types.ObjectId.isValid(id)) &&
            new Set(ids).size === ids.length;
        if (!valid(serviceIds) || !valid(packageIds)) {
            res.status(400).json({
                success: false,
                message: "Provide unique valid serviceIds and packageIds arrays (maximum 20 each).",
            });
            return;
        }
        const [serviceCount, packageCount] = await Promise.all([
            Service.countDocuments({ _id: { $in: serviceIds }, isActive: true, isComplete: true }),
            Package.countDocuments({ _id: { $in: packageIds }, isActive: true, isComplete: true }),
        ]);
        if (serviceCount !== serviceIds.length || packageCount !== packageIds.length) {
            res.status(400).json({
                success: false,
                message: "Selections must refer to active, complete services and packages.",
            });
            return;
        }
        const updatedBy = req.user.userId;
        await HomepageFeatured.findByIdAndUpdate(KEY, { $set: { serviceIds, packageIds, updatedBy } }, { upsert: true, new: true, runValidators: true });
        res.json({ success: true, data: { serviceIds, packageIds } });
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=homepage-featured.controllers.js.map