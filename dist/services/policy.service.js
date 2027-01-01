import mongoose, { Types } from "mongoose";
import { Content } from "../models/policy.model.js";
import { HttpError } from "../utils/httpError.js";
import { escapeCsv } from "../utils/csv.js";
// isActive remains the public contract; these timestamps preserve immutable history.
const mutableDraft = { isActive: false, publishedAt: null, archivedAt: null };
function lifecycle(policy) {
    return policy.isActive
        ? "PUBLISHED"
        : policy.publishedAt || policy.archivedAt
            ? "ARCHIVED"
            : policy.reviewedAt
                ? "REVIEWED"
                : "DRAFT";
}
function present(policy) {
    return { ...policy, lifecycleStatus: lifecycle(policy), revision: policy.__v ?? 0 };
}
function duplicate(error) {
    return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
export class PolicyService {
    static ensureValidId(id) {
        if (!Types.ObjectId.isValid(id))
            throw new HttpError(400, "Invalid policy id");
    }
    static async createPolicy(payload) {
        // The first version is a draft too. Never activate unreviewed content.
        const latest = await Content.findOne({ type: payload.type, userType: payload.userType })
            .sort({ version: -1 })
            .select("version")
            .lean();
        try {
            const policy = await Content.create({
                type: payload.type,
                userType: payload.userType,
                title: payload.title,
                content: payload.content,
                version: (latest?.version ?? 0) + 1,
                isActive: false,
            });
            return present(policy.toObject());
        }
        catch (error) {
            if (duplicate(error))
                throw new HttpError(409, "A policy version was created concurrently. Please retry.");
            throw error;
        }
    }
    static async updatePolicy(id, payload) {
        this.ensureValidId(id);
        const changes = {};
        if (payload.title !== undefined)
            changes.title = payload.title;
        if (payload.content !== undefined)
            changes.content = payload.content;
        if (!Object.keys(changes).length)
            throw new HttpError(400, "At least one field is required");
        const policy = await Content.findOneAndUpdate({ _id: id, ...mutableDraft }, { $set: changes, $unset: { reviewedAt: 1, reviewedBy: 1 }, $inc: { __v: 1 } }, { new: true, runValidators: true }).lean();
        if (!policy) {
            if (!(await Content.exists({ _id: id })))
                throw new HttpError(404, "Policy not found");
            throw new HttpError(409, "Published and archived policies cannot be edited. Create a new draft version.");
        }
        return present(policy);
    }
    static async reviewPolicy(id, expectedRevision, reviewerId) {
        this.ensureValidId(id);
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
            throw new HttpError(400, "A valid expectedRevision is required");
        const policy = await Content.findOneAndUpdate({
            _id: id,
            ...mutableDraft,
            __v: expectedRevision === 0 ? { $in: [0, null] } : expectedRevision,
        }, { $set: { reviewedAt: new Date(), reviewedBy: reviewerId }, $inc: { __v: 1 } }, { new: true, runValidators: true }).lean();
        if (!policy) {
            if (!(await Content.exists({ _id: id })))
                throw new HttpError(404, "Policy not found");
            throw new HttpError(409, "Draft changed or is no longer editable. Refresh before reviewing.");
        }
        return present(policy);
    }
    static async getAllPolicies(page = 1, limit = 20, isActive, type, userType) {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 20;
        const query = {};
        if (type)
            query.type = type;
        if (userType)
            query.userType = userType;
        if (typeof isActive === "boolean")
            query.isActive = isActive;
        // Read the authoritative database, not potentially stale Redis policy snapshots.
        const [data, total] = await Promise.all([
            Content.find(query)
                .sort({ type: 1, userType: 1, version: -1 })
                .skip((safePage - 1) * safeLimit)
                .limit(safeLimit)
                .lean(),
            Content.countDocuments(query),
        ]);
        return {
            data: data.map(present),
            total,
            page: safePage,
            limit: safeLimit,
            totalPages: Math.ceil(total / safeLimit),
        };
    }
    static async togglePolicyStatus(id, isActive, actorId) {
        this.ensureValidId(id);
        const session = await mongoose.startSession();
        try {
            return await session.withTransaction(async () => {
                const policy = await Content.findById(id).session(session);
                if (!policy)
                    throw new HttpError(404, "Policy not found");
                // An already-published version is idempotent, including pre-versioning data.
                if (policy.isActive === isActive)
                    return present(policy.toObject());
                if (!isActive)
                    throw new HttpError(409, "An active policy cannot be disabled. Publish a reviewed replacement instead.");
                if (policy.publishedAt || policy.archivedAt)
                    throw new HttpError(409, "Archived policies cannot be republished. Create and review a new version.");
                if (!policy.reviewedAt || !policy.reviewedBy)
                    throw new HttpError(409, "Review this draft before publishing.");
                const current = await Content.findOne({
                    type: policy.type,
                    userType: policy.userType,
                    $or: [{ isActive: true }, { publishedAt: { $ne: null } }, { archivedAt: { $ne: null } }],
                })
                    .sort({ version: -1 })
                    .session(session);
                if (current && current.version >= policy.version)
                    throw new HttpError(409, "A newer version has already been published. Create a new draft.");
                const now = new Date();
                // Both transitions commit together, or neither does. Unique active index
                // and document write conflicts protect concurrent publication.
                await Content.updateMany({ type: policy.type, userType: policy.userType, isActive: true }, { $set: { isActive: false, archivedAt: now }, $inc: { __v: 1 } }, { session });
                policy.isActive = true;
                policy.publishedAt = now;
                if (actorId)
                    policy.publishedBy = actorId;
                const published = await policy.save({ session });
                return present(published.toObject());
            });
        }
        catch (error) {
            if (duplicate(error) || error instanceof mongoose.Error.VersionError)
                throw new HttpError(409, "Policy changed concurrently. Refresh and retry.");
            throw error;
        }
        finally {
            await session.endSession();
        }
    }
    static async getPolicyByType(type, userType) {
        // All versions remain in Mongo; only the committed active record is public.
        const policy = await Content.findOne({ type, userType, isActive: true })
            .select({ type: 1, userType: 1, title: 1, content: 1, version: 1, publishedAt: 1 })
            .lean();
        if (!policy)
            throw new HttpError(404, `${type} policy not found`);
        return policy;
    }
    static async exportPoliciesToCsv(policyIds) {
        if (!Array.isArray(policyIds) || policyIds.length === 0) {
            throw new HttpError(400, "At least one policy ID is required");
        }
        if (policyIds.length > 1000) {
            throw new HttpError(400, "A maximum of 1000 policies can be exported at once");
        }
        const uniquePolicyIds = [...new Set(policyIds)];
        for (const policyId of uniquePolicyIds) {
            if (!Types.ObjectId.isValid(policyId)) {
                throw new HttpError(400, "Invalid policy ID");
            }
        }
        const policyObjectIds = uniquePolicyIds.map((policyId) => new Types.ObjectId(policyId));
        const policies = await Content.find({ _id: { $in: policyObjectIds } })
            .select([
            "type",
            "userType",
            "version",
            "title",
            "content",
            "isActive",
            "publishedAt",
            "createdAt",
            "updatedAt",
            "reviewedAt",
            "reviewedBy",
            "publishedBy",
            "archivedAt",
        ].join(" "))
            .lean();
        if (policies.length === 0) {
            throw new HttpError(404, "No policies found for export");
        }
        // Preserve the same selection order received from the frontend.
        const policyMap = new Map(policies.map((policy) => [policy._id.toString(), policy]));
        const orderedPolicies = uniquePolicyIds
            .map((policyId) => policyMap.get(policyId))
            .filter((policy) => Boolean(policy));
        const formatDate = (value) => {
            if (!value) {
                return "";
            }
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) {
                return "";
            }
            return date.toISOString();
        };
        const headers = [
            "Policy ID",
            "Type",
            "User Type",
            "Version",
            "Title",
            "Content",
            "Active",
            "Published At",
            "Created At",
            "Updated At",
            "Lifecycle Status",
            "Reviewed At",
            "Reviewed By",
            "Published By",
            "Archived At",
        ];
        const rows = orderedPolicies.map((policy) => [
            policy._id.toString(),
            policy.type,
            policy.userType,
            policy.version,
            policy.title,
            policy.content,
            policy.isActive,
            formatDate(policy.publishedAt),
            formatDate(policy.createdAt),
            formatDate(policy.updatedAt),
            lifecycle(policy),
            formatDate(policy.reviewedAt),
            policy.reviewedBy ?? "",
            policy.publishedBy ?? "",
            formatDate(policy.archivedAt),
        ]);
        const csv = [
            headers.map(escapeCsv).join(","),
            ...rows.map((row) => row.map(escapeCsv).join(",")),
        ].join("\n");
        return { csv, total: orderedPolicies.length };
    }
}
//# sourceMappingURL=policy.service.js.map