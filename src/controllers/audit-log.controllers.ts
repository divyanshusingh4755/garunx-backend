import type { Request, Response } from "express";
import { AuditLog } from "../models/audit-log.model.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { escapeCsv } from "../utils/csv.js";

const fields = "_id actorId actorRole action resourceType resourceId outcome requestId occurredAt";
function filters(req: Request) {
    const q = req.query;

    const filter: Record<string, any> = {};

    const andConditions:
        Record<string, unknown>[] = [];

    // Existing exact-match filters.
    for (const key of [
        "actorId",
        "actorRole",
        "action",
        "resourceType",
        "outcome",
    ]) {
        if (
            typeof q[key] === "string" &&
            q[key]
        ) {
            filter[key] = q[key];
        }
    }

    // Category must not overwrite exact action.
    if (
        typeof q.category === "string" &&
        q.category
    ) {
        andConditions.push({
            action: {
                $regex:
                    "^" +
                    escapeRegex(q.category) +
                    "\\.",
            },
        });
    }

    // Search across existing audit fields.
    const searchTerm =
        typeof q.search === "string"
            ? q.search.trim()
            : "";

    if (searchTerm) {
        const term =
            escapeRegex(searchTerm);

        const searchConditions:
            Record<string, unknown>[] = [
                "action",
                "resourceType",
                "resourceId",
                "requestId",
            ].map(key => ({
                [key]: {
                    $regex: term,
                    $options: "i",
                },
            }));

        // Exact ObjectId matching.
        if (
            /^[a-f0-9]{24}$/i.test(
                searchTerm
            )
        ) {
            searchConditions.push(
                { actorId: searchTerm },
                { _id: searchTerm }
            );
        }

        andConditions.push({
            $or: searchConditions,
        });
    }

    // Preserve existing date-range behaviour.
    if (q.from || q.to) {
        filter.occurredAt = {};

        if (q.from) {
            filter.occurredAt.$gte =
                new Date(String(q.from));
        }

        if (q.to) {
            filter.occurredAt.$lt =
                new Date(
                    new Date(
                        String(q.to)
                    ).getTime() +
                    86400000
                );
        }
    }

    if (andConditions.length > 0) {
        filter.$and = andConditions;
    }

    return filter;
}
export async function listAuditLogs(req: Request, res: Response) {
    try { const page = Number(req.query.page || 1), limit = Number(req.query.limit || 17), filter = filters(req); const [data, total] = await Promise.all([AuditLog.find(filter).select(fields).sort({ occurredAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).maxTimeMS(5000).lean(), AuditLog.countDocuments(filter).maxTimeMS(5000)]); res.set("Cache-Control", "no-store").json({ success: true, data, total, page, limit }); } catch { res.status(500).json({ success: false, message: "Unable to load audit logs" }); }
}
export async function getAuditLog(req: Request, res: Response) { try { const data = await AuditLog.findById(req.params.id).select(fields).lean(); res.set("Cache-Control", "no-store").status(data ? 200 : 404).json({ success: !!data, data }); } catch { res.status(500).json({ success: false, message: "Unable to load audit log" }); } }

export async function exportAuditLogs(
    req: Request,
    res: Response
) {
    try {
        const data = await AuditLog.find({
            _id: {
                $in: req.body.ids,
            },
        })
            .select(fields)
            .sort({
                occurredAt: -1,
                _id: -1,
            })
            .maxTimeMS(5000)
            .lean();

        const keys = fields.split(" ");

        const csv = [
            keys.map(escapeCsv).join(","),

            ...data.map(row =>
                keys.map(key =>
                    escapeCsv(
                        (row as unknown as Record<string, unknown>)[key]
                    )
                ).join(",")
            ),
        ].join("\r\n");

        res
            .set("Cache-Control", "no-store")
            .attachment("audit-logs.csv")
            .type("text/csv")
            .send(csv);

    } catch {
        res.status(500).json({
            success: false,
            message: "Unable to export audit logs",
        });
    }
}
