import type { Request, Response, NextFunction } from "express";
import { FamilyResearchRequestService } from "../services/family-research-request.service.js";
import { HttpError } from "../utils/httpError.js";
import { FamilyResearchQueryService, type FamilyResearchQueryParams } from "../services/family-research-query.service.js";
import { FamilyResearchCompletionService } from "../services/family-research-completion.service.js";
import { FamilyResearchRefundService } from "../services/family-research-refund.service.js";

// Create family research request
export const createFamilyResearchRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        if (!actorId || !actorRole) {
            throw new HttpError(401, "Authentication required");
        }

        const { relatedToMemberId, relationshipToMember, description, bookingId } = req.body;
        const researchRequest = await FamilyResearchRequestService.createRequest({
            actorId,
            actorRole,
            relatedToMemberId,
            relationshipToMember,
            description,
            bookingId,
        });

        res.status(201).json({
            success: true,
            message: "Family research request created successfully",
            data: researchRequest,
        });

    } catch (error) {
        next(error);
    }
};

// Parse validated query parameters
const getResearchQueryParams = (
    req: Request
): FamilyResearchQueryParams => {
    const status = req.query.status;
    const paymentStatus = req.query.paymentStatus;
    const bookingId = req.query.bookingId;
    const customerId = req.query.customerId;
    const treeOwnerId = req.query.treeOwnerId;

    const searchTerm =
        typeof req.query.searchTerm === "string"
            ? req.query.searchTerm.trim()
            : "";

    return {
        page:
            req.query.page !== undefined
                ? Number(req.query.page)
                : 1,

        limit:
            req.query.limit !== undefined
                ? Number(req.query.limit)
                : 20,

        ...(typeof status === "string"
            ? {
                status: status as NonNullable<
                    FamilyResearchQueryParams["status"]
                >,
            }
            : {}),

        ...(typeof paymentStatus === "string"
            ? {
                paymentStatus: paymentStatus as NonNullable<
                    FamilyResearchQueryParams["paymentStatus"]
                >,
            }
            : {}),

        ...(typeof bookingId === "string"
            ? { bookingId }
            : {}),

        ...(typeof customerId === "string"
            ? { customerId }
            : {}),

        ...(typeof treeOwnerId === "string"
            ? { treeOwnerId }
            : {}),

        ...(searchTerm
            ? { searchTerm }
            : {}),
    };
};

// USER / COORDINATOR Get own research requests
export const getMyFamilyResearchRequests = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;

        if (!actorId || !actorRole) {
            throw new HttpError(
                401,
                "Authentication required"
            );
        }

        const data =
            await FamilyResearchQueryService.getMyRequests(
                {
                    actorId,
                    actorRole,
                },
                getResearchQueryParams(req)
            );

        res.status(200).json({
            success: true,
            message:
                "Research requests fetched successfully",
            data,
        });

    } catch (error) {
        next(error);
    }
};

// USER / COORDINATOR Get research request details
export const getMyFamilyResearchRequestById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        const requestId = req.params.requestId;

        if (!actorId || !actorRole) {
            throw new HttpError(401, "Authentication required");
        }

        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const data = await FamilyResearchQueryService.getMyRequestById({ actorId, actorRole }, requestId);

        res.status(200).json({
            success: true,
            message: "Research request fetched successfully",
            data,
        });

    } catch (error) {
        next(error);
    }
};

// ADMIN Get all research requests
export const getAdminFamilyResearchRequests = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const data =
            await FamilyResearchQueryService.getAdminRequests(
                getResearchQueryParams(req)
            );

        res.status(200).json({
            success: true,
            message:
                "Research requests fetched successfully",
            data,
        });

    } catch (error) {
        next(error);
    }
};

// ADMIN Get research request details
export const getAdminFamilyResearchRequestById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const requestId = req.params.requestId;
        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const data = await FamilyResearchQueryService.getAdminRequestById(requestId);
        res.status(200).json({
            success: true,
            message: "Research request fetched successfully",
            data,
        });

    } catch (error) {
        next(error);
    }
};

// ADMIN Complete family research request
export const completeFamilyResearchRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const adminId = req.user?.userId;
        const requestId = req.params.requestId;

        if (!adminId) {
            throw new HttpError(401, "Authentication required");
        }

        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const { resultMemberId, adminNotes } = req.body;

        const data = await FamilyResearchCompletionService.completeRequest({ requestId, adminId, resultMemberId, adminNotes });

        res.status(200).json({
            success: true,
            message: "Family research request completed successfully",
            data,
        });
    } catch (error) {
        next(error);
    }
};

// ADMIN: Cancel research request
export const cancelFamilyResearchRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const adminId = req.user?.userId;
        const requestId = req.params.requestId;
        if (!adminId) {
            throw new HttpError(401, "Authentication required");
        }

        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const data = await FamilyResearchRefundService.cancelRequest({ requestId, adminId, reason: req.body.reason });
        res.status(200).json({
            success: true,
            message: data.paymentStatus === "REFUND_PENDING" ? "Research request cancelled and refund request raised successfully" : "Research request cancelled successfully",
            data,
        });

    } catch (error) {
        next(error);
    }
};

// ADMIN: Process family research wallet refund
export const processFamilyResearchRefund = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const adminId = req.user?.userId;
        const requestId = req.params.requestId;

        if (!adminId) {
            throw new HttpError(401, "Authentication required");
        }

        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const data = await FamilyResearchRefundService.processRefund({ requestId, adminId });
        res.status(200).json({
            success: true,
            message: "Family research refund credited to customer wallet successfully",
            data,
        });
    } catch (error) {
        next(error);
    }
};