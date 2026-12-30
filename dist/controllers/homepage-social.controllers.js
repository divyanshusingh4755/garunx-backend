import { Types } from "mongoose";
import { HomepageSocial } from "../models/homepage-social.model.js";
import { FAQ } from "../models/faq.model.js";
import { Review } from "../models/review.model.js";
const ID = "homepage-social";
const allowedReview = {
    visibility: "PUBLISHED",
    moderationStatus: "CLEAN",
    isDeleted: false,
    direction: "CUSTOMER_TO_COORDINATOR",
};
const idsValid = (items) => Array.isArray(items) &&
    items.length <= 20 &&
    items.every((id) => typeof id === "string" && Types.ObjectId.isValid(id)) &&
    new Set(items).size === items.length;
export async function getHomepageSocial(_req, res, next) {
    try {
        const selection = await HomepageSocial.findById(ID).lean();
        if (!selection)
            return res.json({ success: true, data: { faq: [], testimonials: [] } });
        const [faqs, reviews] = await Promise.all([
            FAQ.find({ _id: { $in: selection.faqIds }, isActive: true, faqType: "User" })
                .select("question answer")
                .lean(),
            Review.find({
                _id: { $in: selection.reviewIds },
                ...allowedReview,
                review: { $type: "string", $ne: "" },
            })
                .select("review rating imageUrl")
                .lean(),
        ]);
        const faqMap = new Map(faqs.map((item) => [String(item._id), item]));
        const reviewMap = new Map(reviews.map((item) => [String(item._id), item]));
        const faq = selection.faqIds.flatMap((id) => {
            const item = faqMap.get(String(id));
            return item ? [{ question: item.question, answer: item.answer }] : [];
        });
        // Reviews are deliberately anonymous unless the customer separately consents
        // to publishing identifying information.
        const testimonials = selection.reviewIds.flatMap((id) => {
            const item = reviewMap.get(String(id));
            return item
                ? [
                    {
                        quote: item.review,
                        rating: item.rating,
                        name: "Verified customer",
                        detail: "Garunx booking",
                        imageUrl: "",
                        imageAlt: "Customer testimonial",
                    },
                ]
                : [];
        });
        res.set("Cache-Control", "no-cache");
        return res.json({ success: true, data: { faq, testimonials } });
    }
    catch (error) {
        next(error);
    }
}
export async function getAdminHomepageSocial(_req, res, next) {
    try {
        const selection = await HomepageSocial.findById(ID).lean();
        return res.json({
            success: true,
            data: {
                faqIds: selection?.faqIds ?? [],
                reviewIds: selection?.reviewIds ?? [],
                updatedAt: selection?.updatedAt ?? null,
            },
        });
    }
    catch (error) {
        next(error);
    }
}
export async function updateHomepageSocial(req, res, next) {
    try {
        const { faqIds, reviewIds } = req.body ?? {};
        if (!idsValid(faqIds) || !idsValid(reviewIds)) {
            return res
                .status(400)
                .json({ success: false, message: "Provide up to 20 unique valid FAQ and review IDs" });
        }
        const [faqCount, reviewCount] = await Promise.all([
            FAQ.countDocuments({ _id: { $in: faqIds }, isActive: true, faqType: "User" }),
            Review.countDocuments({
                _id: { $in: reviewIds },
                ...allowedReview,
                review: { $type: "string", $ne: "" },
            }),
        ]);
        if (faqCount !== faqIds.length || reviewCount !== reviewIds.length) {
            return res.status(400).json({
                success: false,
                message: "Only active FAQs and published, clean customer reviews may be featured",
            });
        }
        const saved = await HomepageSocial.findByIdAndUpdate(ID, {
            $set: { faqIds, reviewIds, updatedBy: req.user.userId },
        }, { upsert: true, new: true, runValidators: true });
        return res.json({
            success: true,
            data: { faqIds: saved.faqIds, reviewIds: saved.reviewIds },
        });
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=homepage-social.controllers.js.map