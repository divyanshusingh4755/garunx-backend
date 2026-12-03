import type { Request, Response, NextFunction } from "express";
import { FamilyResearchPaymentService } from "../services/family-research-payment.service.js";
import { HttpError } from "../utils/httpError.js";

// Create research payment order
export const createFamilyResearchPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const customerId = req.user?.userId;
        const requestId = req.params.requestId;

        if (!customerId) {
            throw new HttpError(401, "Authentication required");
        }

        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const payment = await FamilyResearchPaymentService.createPaymentOrder(requestId, customerId);
        res.status(200).json({
            success: true,
            message: "Research payment details fetched successfully",
            data: payment,
        });

    } catch (error) {
        next(error);
    }
};

// Verify research payment status
export const getFamilyResearchPaymentStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const customerId = req.user?.userId;
        const requestId = req.params.requestId;
        if (!customerId) {
            throw new HttpError(401, "Authentication required");
        }

        if (typeof requestId !== "string") {
            throw new HttpError(400, "Invalid research request ID");
        }

        const payment = await FamilyResearchPaymentService.getPaymentStatus(requestId, customerId);
        res.status(200).json({
            success: true,
            message: "Research payment status fetched successfully",
            data: payment,
        });

    } catch (error) {
        next(error);
    }
};