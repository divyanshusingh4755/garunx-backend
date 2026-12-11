import type { Request, Response, NextFunction } from "express";
import { FamilyTreeAdminService, type AdminFamilyTreeType } from "../services/family-tree-admin.service.js";
import { HttpError } from "../utils/httpError.js";

// ADMIN - GET ALL FAMILY TREES
export const getAdminFamilyTrees = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 20);
        const search = typeof req.query.search === "string" ? req.query.search : "";
        const treeType = (req.query.treeType ?? "ALL") as AdminFamilyTreeType;

        const result = await FamilyTreeAdminService.getAllTrees({ page, limit, search, treeType });

        res.status(200).json({
            success: true,
            message: "Family trees fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

// ADMIN - GET FAMILY TREE LINKED USERS
export const getAdminFamilyTreeLinkedUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const ownerId = req.params.ownerId;

        if (typeof ownerId !== "string" || !ownerId.trim()) {
            throw new HttpError(400, "Family tree owner ID is required");
        }

        const result = await FamilyTreeAdminService.getLinkedUsers(ownerId);

        res.status(200).json({
            success: true,
            message: "Family tree linked users fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};
