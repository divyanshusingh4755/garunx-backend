import { AdminApplicationService } from "../services/admin-application.service.js";
export const submitAdminApplication = async (req, res) => {
    try {
        const data = await AdminApplicationService.submit(req.body);
        return res.status(201).json({
            success: true,
            message: "Admin application submitted successfully",
            data,
        });
    }
    catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message || "Application failed",
        });
    }
};
export const listAdminApplications = async (req, res) => {
    try {
        const status = typeof req.query.status === "string"
            ? req.query.status
            : "PENDING";
        const page = req.query.page !== undefined
            ? Number(req.query.page)
            : 1;
        const limit = req.query.limit !== undefined
            ? Number(req.query.limit)
            : 17;
        const searchTerm = typeof req.query.searchTerm === "string"
            ? req.query.searchTerm.trim()
            : "";
        const result = await AdminApplicationService.list(status, {
            page,
            limit,
            searchTerm,
        });
        return res.status(200).json({
            success: true,
            data: result.data,
            total: result.total,
            currentPage: result.currentPage,
            limit: result.limit,
            totalPages: result.totalPages,
        });
    }
    catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message ||
                "Failed to fetch admin applications",
        });
    }
};
export const decideAdminApplication = async (req, res) => {
    try {
        const adminId = req.user?.userId;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const data = await AdminApplicationService.decide(String(req.params.id), adminId, req.body.decision);
        return res.status(200).json({
            success: true,
            message: `Admin application ${data.status.toLowerCase()}`,
            data,
        });
    }
    catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message || "Decision failed",
        });
    }
};
//# sourceMappingURL=admin-application.controller.js.map