import mongoose from "mongoose";
import { OutboxService } from "../services/outbox.service.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { defaultHomepage } from "../config/homepage-content.js";
import { Homepage, HomepageEnquiry } from "../models/homepage.model.js";
import { validateHomepage, withHomepageAdditions } from "../utils/homepage-validation.js";
import { escapeHomepageSearch, homepageSections, isEnquiryStatus, isHomepageRevision, isHomepageSection, } from "../utils/homepage-admin-validation.js";
const HOMEPAGE_ID = "public-homepage";
const conflict = (res) => res.status(409).json({
    success: false,
    message: "The homepage was changed by another request. Reload the latest content before saving.",
});
const badRequest = (res, message) => res.status(400).json({ success: false, message });
const duplicateKey = (error) => typeof error === "object" && error !== null && "code" in error && error.code === 11000;
async function readHomepage() {
    const page = await Homepage.findById(HOMEPAGE_ID)
        .select("content revision updatedAt updatedBy")
        .lean();
    return {
        exists: Boolean(page),
        content: page?.content ? withHomepageAdditions(page.content) : structuredClone(defaultHomepage),
        revision: page?.revision ?? 0,
        updatedAt: page?.updatedAt ?? null,
        updatedBy: page?.updatedBy ?? null,
    };
}
function homepageMeta(page) {
    return {
        revision: page.revision,
        source: page.exists ? "SAVED" : "DEFAULT",
        updatedAt: page.updatedAt,
        updatedBy: page.updatedBy,
    };
}
function revisionFilter(revision) {
    // Homepage documents created before this API have no revision field.
    return revision === 0
        ? { _id: HOMEPAGE_ID, $or: [{ revision: 0 }, { revision: { $exists: false } }] }
        : { _id: HOMEPAGE_ID, revision };
}
async function saveVersionedHomepage(snapshot, content, actorId) {
    if (!snapshot.exists) {
        // Inserting with the unique singleton ID protects the initial-save race.
        try {
            return await Homepage.create({ _id: HOMEPAGE_ID, content, updatedBy: actorId, revision: 1 });
        }
        catch (error) {
            if (duplicateKey(error))
                return null;
            throw error;
        }
    }
    return Homepage.findOneAndUpdate(revisionFilter(snapshot.revision), { $set: { content, updatedBy: actorId }, $inc: { revision: 1 } }, { new: true, runValidators: true, upsert: false });
}
function savedPayload(page) {
    return {
        success: true,
        data: page.content,
        meta: {
            revision: page.revision ?? 0,
            source: "SAVED",
            updatedAt: page.updatedAt ?? null,
            updatedBy: page.updatedBy,
        },
    };
}
// The public frontend contract remains exactly { success, data }.
export async function getHomepage(_req, res, next) {
    try {
        const page = await Homepage.findById(HOMEPAGE_ID).select("content").lean();
        res.set("Cache-Control", "no-cache");
        res.json({
            success: true,
            data: page?.content ? withHomepageAdditions(page.content) : defaultHomepage,
        });
    }
    catch (error) {
        next(error);
    }
}
export async function getAdminHomepage(_req, res, next) {
    res.set("Cache-Control", "no-store");
    try {
        const page = await readHomepage();
        res.json({
            success: true,
            data: page.content,
            meta: homepageMeta(page),
            sections: homepageSections,
        });
    }
    catch (error) {
        next(error);
    }
}
export async function getHomepageSection(req, res, next) {
    res.set("Cache-Control", "no-store");
    const section = req.params.section;
    if (!isHomepageSection(section))
        return badRequest(res, "Unknown homepage section");
    try {
        const page = await readHomepage();
        res.json({ success: true, section, data: page.content[section], meta: homepageMeta(page) });
    }
    catch (error) {
        next(error);
    }
}
export async function updateHomepage(req, res, next) {
    res.set("Cache-Control", "no-store");
    let content;
    try {
        content = validateHomepage(req.body?.content);
    }
    catch (error) {
        return badRequest(res, error instanceof Error ? error.message : "Invalid homepage content");
    }
    const expected = req.body?.expectedRevision;
    if (expected !== undefined && !isHomepageRevision(expected))
        return badRequest(res, "expectedRevision must be a non-negative safe integer");
    try {
        if (expected !== undefined) {
            const snapshot = await readHomepage();
            if (snapshot.revision !== expected)
                return conflict(res);
            const page = await saveVersionedHomepage(snapshot, content, req.user.userId);
            return page ? res.json(savedPayload(page)) : conflict(res);
        }
        // Preserve the legacy full-replacement API. Existing clients may omit the
        // revision; every such write still advances it and invalidates stale editors.
        const makeUpdate = () => ({
            $set: { content, updatedBy: req.user.userId },
            $inc: { revision: 1 },
        });
        let page;
        try {
            page = await Homepage.findOneAndUpdate({ _id: HOMEPAGE_ID }, makeUpdate(), {
                upsert: true,
                new: true,
                runValidators: true,
                setDefaultsOnInsert: false,
            });
        }
        catch (error) {
            if (!duplicateKey(error))
                throw error;
            // Another writer inserted the singleton concurrently. Preserve legacy
            // last-write-wins semantics while incrementing its new revision.
            page = await Homepage.findOneAndUpdate({ _id: HOMEPAGE_ID }, makeUpdate(), {
                upsert: false,
                new: true,
                runValidators: true,
            });
        }
        return page ? res.json(savedPayload(page)) : conflict(res);
    }
    catch (error) {
        next(error);
    }
}
// Replace just one named section, preserving every other stored field. Validate
// the resulting whole document so the existing 90KB and URL restrictions apply.
export async function updateHomepageSection(req, res, next) {
    res.set("Cache-Control", "no-store");
    const section = req.params.section;
    if (!isHomepageSection(section))
        return badRequest(res, "Unknown homepage section");
    const expected = req.body?.expectedRevision;
    if (!isHomepageRevision(expected))
        return badRequest(res, "expectedRevision is required and must be a non-negative safe integer");
    try {
        const snapshot = await readHomepage();
        if (snapshot.revision !== expected)
            return conflict(res);
        let content;
        try {
            content = validateHomepage({ ...snapshot.content, [section]: req.body?.content });
        }
        catch (error) {
            return badRequest(res, error instanceof Error ? error.message : "Invalid homepage section");
        }
        const page = await saveVersionedHomepage(snapshot, content, req.user.userId);
        if (!page)
            return conflict(res);
        const result = savedPayload(page);
        return res.json({ success: true, section, data: result.data[section], meta: result.meta });
    }
    catch (error) {
        next(error);
    }
}
export async function createHomepageEnquiry(req, res, next) {
    res.set("Cache-Control", "no-store");
    try {
        const { name, phone, email, details, firstName, lastName, message } = req.body;
        const enquiry = await mongoose.connection.transaction(async (session) => {
            const [record] = await HomepageEnquiry.create([
                typeof firstName === "string"
                    ? {
                        name: `${firstName} ${lastName}`,
                        firstName,
                        lastName,
                        phone: "",
                        email,
                        details: message,
                    }
                    : { name, phone, email: email || "", details },
            ], { session });
            if (!record)
                throw new Error("Enquiry could not be saved");
            await OutboxService.createEvent({
                eventId: `HOMEPAGE.ENQUIRY_CREATED:${record.id}`,
                eventType: DOMAIN_EVENTS.HOMEPAGE_ENQUIRY_CREATED,
                aggregateType: "HOMEPAGE_ENQUIRY",
                aggregateId: record.id,
                payload: { enquiryId: record.id },
                session,
            });
            return record;
        });
        res.status(201).json({ success: true, data: { id: enquiry.id } });
    }
    catch (error) {
        next(error);
    }
}
const withEnquiryStatus = (enquiry) => ({
    ...enquiry,
    status: enquiry.status ?? "PENDING",
});
const enquiryStatusFilter = (status) => status === "PENDING"
    ? { $or: [{ status: "PENDING" }, { status: { $exists: false } }] }
    : { status };
export async function getHomepageEnquiries(req, res, next) {
    res.set("Cache-Control", "no-store");
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 20);
        const conditions = [];
        if (isEnquiryStatus(req.query.status))
            conditions.push(enquiryStatusFilter(req.query.status));
        if (typeof req.query.search === "string" && req.query.search.trim()) {
            const search = escapeHomepageSearch(req.query.search.trim());
            conditions.push({
                $or: [{ name: search }, { email: search }, { phone: search }, { details: search }],
            });
        }
        const filter = conditions.length ? { $and: conditions } : {};
        const [data, total] = await Promise.all([
            HomepageEnquiry.find(filter)
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            HomepageEnquiry.countDocuments(filter),
        ]);
        res.json({
            success: true,
            data: data.map(withEnquiryStatus),
            total,
            currentPage: page,
            limit,
            totalPages: Math.ceil(total / limit),
        });
    }
    catch (error) {
        next(error);
    }
}
export async function getHomepageEnquiry(req, res, next) {
    res.set("Cache-Control", "no-store");
    try {
        const enquiry = await HomepageEnquiry.findById(req.params.enquiryId).lean();
        if (!enquiry)
            return res.status(404).json({ success: false, message: "Enquiry not found" });
        res.json({ success: true, data: withEnquiryStatus(enquiry) });
    }
    catch (error) {
        next(error);
    }
}
export async function updateHomepageEnquiryStatus(req, res, next) {
    res.set("Cache-Control", "no-store");
    const { status, expectedStatus, note } = req.body ?? {};
    if (!isEnquiryStatus(status) || !isEnquiryStatus(expectedStatus)) {
        return badRequest(res, "status and expectedStatus must be valid enquiry statuses");
    }
    if (status === expectedStatus)
        return badRequest(res, "Select a different enquiry status");
    if (note !== undefined && (typeof note !== "string" || note.trim().length > 1000))
        return badRequest(res, "note must be a string of at most 1000 characters");
    if (status === "REJECTED" && !note?.trim())
        return badRequest(res, "A reason is required when rejecting an enquiry");
    try {
        const enquiry = await HomepageEnquiry.findOneAndUpdate({ _id: req.params.enquiryId, ...enquiryStatusFilter(expectedStatus) }, {
            $set: {
                status,
                statusNote: note?.trim() ?? "",
                statusUpdatedAt: new Date(),
                statusUpdatedBy: req.user.userId,
            },
        }, { new: true, runValidators: true }).lean();
        if (!enquiry) {
            if (!(await HomepageEnquiry.exists({ _id: req.params.enquiryId }))) {
                return res.status(404).json({ success: false, message: "Enquiry not found" });
            }
            return res.status(409).json({
                success: false,
                message: "The enquiry status has changed. Reload it before updating.",
            });
        }
        res.json({ success: true, data: withEnquiryStatus(enquiry) });
    }
    catch (error) {
        next(error);
    }
}
//# sourceMappingURL=homepage.controllers.js.map