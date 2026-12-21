import { AuditLog } from "../models/audit-log.model.js";
const fields = "_id actorId actorRole action resourceType resourceId outcome requestId occurredAt";
function filters(req) {
    const q = req.query;
    const filter = {};
    for (const key of ["actorId", "actorRole", "action", "resourceType", "outcome"])
        if (q[key])
            filter[key] = q[key];
    if (q.category)
        filter.action = { $regex: "^" + q.category + "\\." };
    if (q.search) {
        const term = String(q.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.$or = ["action", "resourceType", "resourceId", "requestId"].map(key => ({ [key]: { $regex: term, $options: "i" } }));
        if (/^[a-f0-9]{24}$/i.test(String(q.search)))
            filter.$or.push({ actorId: q.search }, { _id: q.search });
    }
    if (q.from || q.to) {
        filter.occurredAt = {};
        if (q.from)
            filter.occurredAt.$gte = new Date(String(q.from));
        if (q.to)
            filter.occurredAt.$lt = new Date(new Date(String(q.to)).getTime() + 86400000);
    }
    return filter;
}
export async function listAuditLogs(req, res) {
    try {
        const page = Number(req.query.page || 1), limit = Number(req.query.limit || 17), filter = filters(req);
        const [data, total] = await Promise.all([AuditLog.find(filter).select(fields).sort({ occurredAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).maxTimeMS(5000).lean(), AuditLog.countDocuments(filter).maxTimeMS(5000)]);
        res.set("Cache-Control", "no-store").json({ success: true, data, total, page, limit });
    }
    catch {
        res.status(500).json({ success: false, message: "Unable to load audit logs" });
    }
}
export async function getAuditLog(req, res) { try {
    const data = await AuditLog.findById(req.params.id).select(fields).lean();
    res.set("Cache-Control", "no-store").status(data ? 200 : 404).json({ success: !!data, data });
}
catch {
    res.status(500).json({ success: false, message: "Unable to load audit log" });
} }
export async function exportAuditLogs(req, res) { try {
    const data = await AuditLog.find({ _id: { $in: req.body.ids } }).select(fields).sort({ occurredAt: -1, _id: -1 }).maxTimeMS(5000).lean();
    const keys = fields.split(" ");
    const cell = (v) => { let s = v instanceof Date ? v.toISOString() : String(v ?? ""); if (/^[=+@\-\t\r\n]/.test(s))
        s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = [keys.join(","), ...data.map(row => keys.map(k => cell(row[k])).join(","))].join("\r\n");
    res.set("Cache-Control", "no-store").attachment("audit-logs.csv").type("text/csv").send(csv);
}
catch {
    res.status(500).json({ success: false, message: "Unable to export audit logs" });
} }
//# sourceMappingURL=audit-log.controllers.js.map