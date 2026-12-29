import FamilyTreeService, {} from "../services/family-tree.service.js";
import { FamilyRelation, Gender, MemberLifeStatus } from "../types/enums.js";
import { resolveFamilyTreeOwnerId } from "../services/access.service.js";
import { Role } from "../types/rbac.js";
import { Types } from "mongoose";
import { User } from "../models/user.model.js";
import { FamilyMember } from "../models/family-member.model.js";
import { FamilyTreeDiscoveryService } from "../services/family-tree-discovery.service.js";
import { FamilyTreeMemberAccessService } from "../services/family-tree-member-access.service.js";
import { resolveCustomerFamilyTreeAccess } from "../services/resolve-customer-family-tree-access.service.js";
import { FamilyTreePermissionsService } from "../services/family-tree-permissions.service.js";
import { HttpError } from "../utils/httpError.js";
const getAuthenticatedUser = (req) => {
    const userId = req.user?.userId;
    const role = req.user?.role;
    if (!userId || !role) {
        return null;
    }
    return { userId, role };
};
const getStringParam = (value, fieldName) => {
    if (Array.isArray(value)) {
        throw new Error(`Invalid ${fieldName}`);
    }
    return value;
};
const getRequiredStringParam = (value, fieldName) => {
    const parsedValue = getStringParam(value, fieldName);
    if (!parsedValue?.trim()) {
        throw new Error(`${fieldName} is required`);
    }
    return parsedValue.trim();
};
const getSourceFromRole = (role) => {
    const normalizedRole = role.trim().toUpperCase();
    switch (normalizedRole) {
        case Role.USER: return "CUSTOMER_SELF";
        case Role.COORDINATOR: return "COORDINATOR_BOOKING";
        case Role.ADMIN: return "ADMIN_MANUAL";
        default: throw new Error("Role is not authorized to modify a family tree");
    }
};
const resolveTreeAccess = async (req, allowSharedGraph = false) => {
    const authenticatedUser = getAuthenticatedUser(req);
    if (!authenticatedUser) {
        throw new Error("Unauthorized");
    }
    const requestedOwnerId = getStringParam(req.params.ownerId, "family tree owner ID");
    const access = await resolveFamilyTreeOwnerId({
        actorId: authenticatedUser.userId,
        actorRole: authenticatedUser.role,
        allowSharedGraph,
        ...(requestedOwnerId && { requestedOwnerId }),
    });
    return { authenticatedUser, access };
};
const buildActorContext = (authenticatedUser, access) => {
    const isSelfAccess = access.ownerId === authenticatedUser.userId;
    return {
        ownerId: access.ownerId,
        actorId: authenticatedUser.userId,
        actorRole: authenticatedUser.role,
        source: isSelfAccess ? "CUSTOMER_SELF" : getSourceFromRole(authenticatedUser.role),
        ...(access.bookingId && { bookingId: access.bookingId }),
        ...(access.bookingReference && { bookingReference: access.bookingReference }),
    };
};
const resolveFamilyTreeMutationAccess = async (req) => {
    const authenticatedUser = getAuthenticatedUser(req);
    if (!authenticatedUser) {
        throw new Error("Unauthorized");
    }
    const requestedOwnerId = getStringParam(req.params.ownerId, "family tree owner ID");
    // Customer access: OWNER, MEMBER or NONE.
    if (authenticatedUser.role === Role.USER) {
        if (requestedOwnerId !== undefined) {
            throw new Error("Not authorized to specify another tree owner");
        }
        const customerAccess = await resolveCustomerFamilyTreeAccess(authenticatedUser.userId);
        const context = {
            ownerId: customerAccess.ownerId,
            actorId: customerAccess.actorId,
            actorRole: authenticatedUser.role,
            source: "CUSTOMER_SELF",
        };
        return {
            authenticatedUser,
            context,
            customerAccess,
        };
    }
    // Delegation is derived server-side, never from the request body.
    if (authenticatedUser.role === Role.COORDINATOR) {
        const customerId = getRequiredStringParam(req.params.ownerId, "family tree owner ID");
        const { access } = await resolveTreeAccess(req, true);
        const customerAccess = await resolveCustomerFamilyTreeAccess(customerId);
        if (access.ownerId !== customerAccess.ownerId || !access.bookingId) {
            throw new Error("Not authorized to manage this family tree");
        }
        return {
            authenticatedUser,
            context: {
                ...buildActorContext(authenticatedUser, access),
                delegatedCustomerId: customerAccess.actorId,
            },
            customerAccess,
        };
    }
    // Admin operations resolve the actual tree owner; route RBAC remains mandatory.
    const access = await resolveFamilyTreeOwnerId({
        actorId: authenticatedUser.userId,
        actorRole: authenticatedUser.role,
        allowSharedGraph: true,
        ...(requestedOwnerId && { requestedOwnerId }),
    });
    const context = buildActorContext(authenticatedUser, access);
    return {
        authenticatedUser,
        context,
        customerAccess: null,
    };
};
// Whole-tree history and CSV contain sensitive information beyond branch permissions.
const resolveWholeTreeReadAccess = async (req) => {
    const { authenticatedUser, access } = await resolveTreeAccess(req, true);
    const customerId = authenticatedUser.role === Role.USER
        ? authenticatedUser.userId
        : getRequiredStringParam(req.params.ownerId, "family tree owner ID");
    const customerAccess = await resolveCustomerFamilyTreeAccess(customerId);
    if (authenticatedUser.role !== Role.ADMIN && customerAccess.type === "MEMBER") {
        throw new Error("Not authorized to access whole-tree history or export through a joined member");
    }
    if (customerAccess.ownerId !== access.ownerId) {
        throw new Error("Not authorized to access this family tree");
    }
    return access;
};
const getErrorStatusCode = (error, defaultStatusCode = 400) => {
    if (error instanceof HttpError) {
        return error.statusCode;
    }
    if (!(error instanceof Error)) {
        return defaultStatusCode;
    }
    const message = error.message.toLowerCase();
    if (message === "approved family tree request has no active member linkage")
        return 409;
    if (message === "unauthorized") {
        return 401;
    }
    if (message === "verified active account required" ||
        message.includes("unauthorized family tree operation") ||
        message.includes("not authorized") ||
        message.includes("not assigned") ||
        message.includes("role is not authorized") ||
        message.includes("not linked to this family tree") ||
        message.includes("cannot edit another user's linked member") ||
        message.includes("you can only edit your own member") ||
        message.includes("new relatives must be linked to your own member") ||
        message.includes("cannot add shared ancestors") ||
        message.includes("joined members cannot create")) {
        return 403;
    }
    if (message.includes("not found")) {
        return 404;
    }
    if (message.includes("invalid") ||
        message.includes("required") ||
        message.includes("cannot") ||
        message.includes("do not belong") ||
        message.includes("duplicate")) {
        return 400;
    }
    return defaultStatusCode;
};
const getErrorMessage = (error, fallbackMessage) => {
    return error instanceof Error ? error.message : fallbackMessage;
};
export const addFamilyMember = async (req, res) => {
    try {
        const { authenticatedUser, context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        const { restoreMemberId } = req.body;
        // Existing member restoration flow.
        if (restoreMemberId !== undefined) {
            if (typeof restoreMemberId !== "string" || !restoreMemberId.trim()) {
                throw new Error("Invalid restore member ID");
            }
            // Allow both owner and invited member.
            if (authenticatedUser.role !== Role.USER || context.source !== "CUSTOMER_SELF" || !customerAccess || !["OWNER", "MEMBER"].includes(customerAccess.type)) {
                throw new Error("Not authorized to restore members through add-member API");
            }
            const unsupportedFields = Object.keys(req.body).filter((key) => key !== "restoreMemberId");
            if (unsupportedFields.length > 0) {
                throw new Error("Cannot combine member restoration with member creation fields");
            }
            const familyMember = await FamilyTreeService.restoreFamilyMember(context, restoreMemberId.trim(), "Restored through add-member API");
            return res.status(200).json({
                success: true,
                message: "Family member restored successfully",
                operation: "RESTORED",
                familyMember,
            });
        }
        const payload = { ...req.body };
        if (payload.researchRequestId && (authenticatedUser.role !== Role.ADMIN || !req.params.ownerId)) {
            return res.status(403).json({ success: false, message: "Research completion requires admin access" });
        }
        // New customer must first create SELF.
        if (customerAccess?.type === "NONE") {
            if (payload.relation !== FamilyRelation.SELF) {
                throw new Error("Create your SELF member before adding relatives");
            }
        }
        // Joined member authorization.
        if (customerAccess?.type === "MEMBER") {
            if (!customerAccess.selfMemberId) {
                throw new Error("Linked family member not found");
            }
            if (payload.relation === FamilyRelation.SELF) {
                throw new Error("Not authorized to create another SELF member");
            }
            if (payload.relatedToMemberId && payload.relatedToMemberId !== customerAccess.selfMemberId) {
                throw new Error("Not authorized to add relatives to another member");
            }
            if (!["HUSBAND", "WIFE", "SON", "DAUGHTER"].includes(payload.relationshipToMember)) {
                throw new Error("Not authorized to add this family relationship");
            }
            if (payload.relation !== payload.relationshipToMember) {
                throw new Error("Family relation must match the relationship to your member");
            }
            // Always use the authenticated user's linked member.
            payload.relatedToMemberId = customerAccess.selfMemberId;
        }
        const familyMember = await FamilyTreeService.addFamilyMember(context, payload);
        return res.status(201).json({
            success: true,
            message: "Family member added successfully",
            operation: "CREATED",
            familyMember,
        });
    }
    catch (error) {
        return res
            .status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to add family member"),
        });
    }
};
export const getFamilyTree = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Family-Tree-Version", "v6-backend");
    try {
        const authenticatedUser = getAuthenticatedUser(req);
        if (!authenticatedUser) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const actorId = authenticatedUser.userId;
        const actorRole = authenticatedUser.role.trim().toUpperCase();
        let targetUserId;
        // 1. Resolve the target customer.
        if (actorRole === Role.USER) {
            if (req.params.ownerId !== undefined) {
                return res.status(403).json({
                    success: false,
                    message: "Not authorized to access another user",
                });
            }
            targetUserId = actorId;
        }
        else if (actorRole === Role.ADMIN || actorRole === Role.COORDINATOR) {
            targetUserId = getRequiredStringParam(req.params.ownerId, "family tree owner ID");
            // Preserve existing authorization and booking checks.
            await resolveTreeAccess(req, true);
        }
        else {
            return res.status(403).json({
                success: false,
                message: "Not authorized to access family tree",
            });
        }
        // 2. Validate the target customer ID.
        if (!Types.ObjectId.isValid(targetUserId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid family tree user ID",
            });
        }
        // 3. Use exactly the same retrieval service
        // for USER, ADMIN and COORDINATOR.
        const result = await FamilyTreeService.getUnifiedFamilyTree(targetUserId);
        // 4. Do not expose customer mutation permissions
        // as Coordinator or Admin permissions.
        const familyTree = actorRole === Role.USER || actorRole === Role.COORDINATOR
            ? result.familyTree
            : {
                ...result.familyTree,
                nodes: result.familyTree.nodes.map((node) => {
                    if (node.hidden) {
                        return node;
                    }
                    if ("permissions" in node.data) {
                        const { permissions, ...data } = node.data;
                        return {
                            ...node,
                            data,
                        };
                    }
                    return node;
                }),
            };
        // 5. Return the resolved family tree.
        return res.status(200).json({
            success: true,
            message: result.access.hasFamilyTree ? "Family tree fetched successfully" : "No family members found",
            ...(actorRole !== Role.ADMIN && { access: result.access, }),
            familyTree,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 500)).json({
            success: false,
            message: getErrorMessage(error, "Failed to fetch family tree"),
        });
    }
};
export const getFamilyMembers = async (req, res) => {
    try {
        const { authenticatedUser, access } = await resolveTreeAccess(req, true);
        const ownerId = authenticatedUser.role === Role.USER
            ? (await resolveCustomerFamilyTreeAccess(authenticatedUser.userId)).ownerId
            : access.ownerId;
        const { search, relation, gender, lifeStatus, page, limit } = req.query;
        const filters = {
            page: typeof page === "number" ? page : typeof page === "string" ? Number(page) : 1,
            limit: typeof limit === "number" ? limit : typeof limit === "string" ? Number(limit) : 20,
        };
        if (typeof search === "string") {
            filters.search = search.trim();
        }
        if (typeof relation === "string") {
            filters.relation = relation;
        }
        if (typeof gender === "string") {
            filters.gender = gender;
        }
        if (typeof lifeStatus === "string") {
            filters.lifeStatus = lifeStatus;
        }
        const result = await FamilyTreeService.getFamilyMembers(ownerId, filters, true);
        return res.status(200).json({
            success: true,
            message: "Family members fetched successfully",
            ...result,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 500)).json({
            success: false,
            message: getErrorMessage(error, "Failed to fetch family members"),
        });
    }
};
export const getFamilyMemberById = async (req, res) => {
    try {
        const { authenticatedUser, access } = await resolveTreeAccess(req, true);
        const ownerId = authenticatedUser.role === Role.USER
            ? (await resolveCustomerFamilyTreeAccess(authenticatedUser.userId)).ownerId
            : access.ownerId;
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const familyMember = await FamilyTreeService.getFamilyMemberById(ownerId, familyMemberId, true);
        return res.status(200).json({
            success: true,
            message: "Family member fetched successfully",
            familyMember,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 500)).json({
            success: false,
            message: getErrorMessage(error, "Failed to fetch family member"),
        });
    }
};
export const updateFamilyMember = async (req, res) => {
    try {
        const { context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        if (customerAccess?.type === "NONE") {
            throw new Error("Family tree not found");
        }
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const familyMember = await FamilyTreeService.updateFamilyMember(context, familyMemberId, req.body);
        return res.status(200).json({
            success: true,
            message: "Family member updated successfully",
            familyMember,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to update family member"),
        });
    }
};
export const deleteFamilyMember = async (req, res) => {
    try {
        const { context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        if (customerAccess?.type === "NONE") {
            throw new Error("Family tree not found");
        }
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        if (reason.length < 3) {
            return res.status(400).json({
                success: false,
                message: "Deletion reason is required and must contain at least 3 characters",
            });
        }
        const deletedMember = await FamilyTreeService.deleteFamilyMember(context, familyMemberId, reason);
        return res.status(200).json({
            success: true,
            message: "Family member deleted successfully",
            deletedMember,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to delete family member"),
        });
    }
};
export const getFamilyTreeActivities = async (req, res) => {
    try {
        const access = await resolveWholeTreeReadAccess(req);
        const { action, familyMemberId, performedBy, bookingId, searchTerm, page, limit, } = req.query;
        const result = await FamilyTreeService.getFamilyTreeActivities(access.ownerId, {
            ...(typeof action === "string" && {
                action,
            }),
            ...(typeof familyMemberId === "string" && {
                familyMemberId,
            }),
            ...(typeof performedBy === "string" && {
                performedBy,
            }),
            ...(typeof bookingId === "string" && {
                bookingId,
            }),
            ...(typeof searchTerm === "string" &&
                searchTerm.trim() && {
                searchTerm: searchTerm.trim(),
            }),
            page: typeof page === "number"
                ? page
                : typeof page === "string"
                    ? Number(page)
                    : 1,
            limit: typeof limit === "number"
                ? limit
                : typeof limit === "string"
                    ? Number(limit)
                    : 20,
        });
        return res.status(200).json({
            success: true,
            message: "Family tree activities fetched successfully",
            ...result,
        });
    }
    catch (error) {
        return res
            .status(getErrorStatusCode(error, 500))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to fetch family tree activities"),
        });
    }
};
export const getFamilyMemberActivities = async (req, res) => {
    try {
        const access = await resolveWholeTreeReadAccess(req);
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const { searchTerm, page, limit, } = req.query;
        const result = await FamilyTreeService.getFamilyMemberActivities(access.ownerId, familyMemberId, {
            ...(typeof searchTerm === "string" &&
                searchTerm.trim() && {
                searchTerm: searchTerm.trim(),
            }),
            page: typeof page === "number"
                ? page
                : typeof page === "string"
                    ? Number(page)
                    : 1,
            limit: typeof limit === "number"
                ? limit
                : typeof limit === "string"
                    ? Number(limit)
                    : 20,
        });
        return res.status(200).json({
            success: true,
            message: "Family member activities fetched successfully",
            ...result,
        });
    }
    catch (error) {
        return res
            .status(getErrorStatusCode(error, 500))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to fetch family member activities"),
        });
    }
};
export const restoreFamilyMember = async (req, res) => {
    try {
        const { context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        if (customerAccess?.type === "NONE") {
            throw new Error("Family tree not found");
        }
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : undefined;
        const restoredMember = await FamilyTreeService.restoreFamilyMember(context, familyMemberId, reason);
        return res.status(200).json({
            success: true,
            message: "Family member restored successfully",
            restoredMember,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to restore family member"),
        });
    }
};
export const exportFamilyMembersCsv = async (req, res) => {
    try {
        const access = await resolveWholeTreeReadAccess(req);
        const { memberIds, } = req.body;
        const result = await FamilyTreeService.exportFamilyMembersToCsv(access.ownerId, memberIds);
        const timestamp = new Date()
            .toISOString()
            .replace(/[:.]/g, "-");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="family-members-${timestamp}.csv"`);
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Export-Count", String(result.total));
        return res
            .status(200)
            .send("\uFEFF" + result.csv);
    }
    catch (error) {
        return res
            .status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to export family members"),
        });
    }
};
export const linkFamilyRelationship = async (req, res) => {
    try {
        const { context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        if (customerAccess?.type === "NONE") {
            throw new Error("Family tree not found");
        }
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const familyMember = await FamilyTreeService.linkRelationship(context, familyMemberId, req.body);
        return res.status(200).json({
            success: true,
            message: "Family relationship linked successfully",
            familyMember,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to link family relationship"),
        });
    }
};
export const unlinkFamilyRelationship = async (req, res) => {
    try {
        const { context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        if (customerAccess?.type === "NONE") {
            throw new Error("Family tree not found");
        }
        const familyMemberId = getRequiredStringParam(req.params.id, "Family member ID");
        const relatedMemberId = getRequiredStringParam(req.params.relatedMemberId, "Related family member ID");
        const familyMember = await FamilyTreeService.unlinkRelationship(context, familyMemberId, relatedMemberId, req.body);
        return res.status(200).json({
            success: true,
            message: "Family relationship unlinked successfully",
            familyMember,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 400))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to unlink family relationship"),
        });
    }
};
export const getSharedFamilyTreeAccess = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const member = await FamilyMember.findOne({
            linkedUserId: actor._id,
            isDeleted: false,
        })
            .select("_id ownerId")
            .lean();
        if (!member) {
            return res.status(404).json({
                success: false,
                message: "No linked family member found",
            });
        }
        return res.status(200).json({
            success: true,
            access: {
                ownerId: member.ownerId.toString(),
                linkedMemberId: member._id.toString(),
            },
        });
    }
    catch {
        return res.status(500).json({
            success: false,
            message: "Failed to resolve shared family tree access",
        });
    }
};
export const getSharedFamilyTree = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const familyTree = await FamilyTreeService.getSharedFamilyTree(actorId);
        return res.status(200).json({
            success: true,
            message: "Shared family tree fetched successfully",
            familyTree,
        });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : "Failed to fetch shared family tree";
        const status = message === "No linked family member found" ? 404
            : message === "Linked member is not in the family tree"
                ? 403 : message === "Invalid authenticated user ID"
                ? 401 : 500;
        return res.status(status).json({
            success: false,
            message,
        });
    }
};
export const updateSharedSelfMember = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        if (actorRole !== Role.USER) {
            return res.status(403).json({
                success: false,
                message: "Access denied",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const member = await FamilyMember.findOne({
            linkedUserId: actor._id,
            isDeleted: false,
        })
            .select("_id ownerId")
            .lean();
        if (!member) {
            return res.status(404).json({
                success: false,
                message: "Linked family member not found",
            });
        }
        // Original owner continues using existing APIs.
        if (member.ownerId.toString() === actorId) {
            return res.status(403).json({
                success: false,
                message: "Use the existing family member update API",
            });
        }
        const context = {
            ownerId: member.ownerId.toString(),
            actorId,
            actorRole,
            source: "CUSTOMER_SELF",
        };
        const familyMember = await FamilyTreeService.updateFamilyMember(context, member._id.toString(), req.body);
        return res.status(200).json({
            success: true,
            message: "Family member updated successfully",
            familyMember,
        });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : "Failed to update family member";
        const forbidden = message.includes("only update") || message.includes("not authorized");
        return res.status(forbidden ? 403 : 400).json({
            success: false,
            message,
        });
    }
};
export const addSharedFamilyMember = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        if (actorRole !== Role.USER) {
            return res.status(403).json({
                success: false,
                message: "Access denied",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const linkedMember = await FamilyMember.findOne({
            linkedUserId: actor._id,
            isDeleted: false,
        })
            .select("_id ownerId")
            .lean();
        if (!linkedMember) {
            return res.status(404).json({
                success: false,
                message: "Linked family member not found",
            });
        }
        if (linkedMember.ownerId.toString() === actorId) {
            return res.status(403).json({
                success: false,
                message: "Use the existing add-member API",
            });
        }
        const context = { ownerId: linkedMember.ownerId.toString(), actorId, actorRole, source: "CUSTOMER_SELF" };
        // Do not accept a client-selected parent/related member.
        const payload = { ...req.body, relatedToMemberId: linkedMember._id.toString() };
        const familyMember = await FamilyTreeService.addFamilyMember(context, payload);
        return res.status(201).json({
            success: true,
            message: "Family member added successfully",
            familyMember,
        });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : "Failed to add shared family member";
        return res.status(message.includes("only add") || message.includes("Joined members") || message.includes("not linked") ? 403 : 400)
            .json({
            success: false,
            message,
        });
    }
};
export const updateSharedBranchMember = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        const memberId = req.params.id;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        if (actorRole !== Role.USER) {
            return res.status(403).json({
                success: false,
                message: "Access denied",
            });
        }
        if (typeof memberId !== "string" || !Types.ObjectId.isValid(memberId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid family member ID",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const self = await FamilyMember.findOne({
            linkedUserId: actor._id,
            isDeleted: false,
        })
            .select("_id ownerId")
            .lean();
        if (!self) {
            return res.status(403).json({
                success: false,
                message: "No linked family tree access",
            });
        }
        if (self.ownerId.toString() === actorId) {
            return res.status(403).json({
                success: false,
                message: "Use the existing family tree API",
            });
        }
        const context = {
            ownerId: self.ownerId.toString(),
            actorId,
            actorRole,
            source: "CUSTOMER_SELF",
        };
        const familyMember = await FamilyTreeService.updateFamilyMember(context, memberId, req.body);
        return res.status(200).json({
            success: true,
            message: "Family member updated successfully",
            familyMember,
        });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : "Failed to update family member";
        const forbidden = message.toLowerCase().includes("not authorized");
        return res.status(forbidden ? 403 : 400).json({
            success: false,
            message,
        });
    }
};
export const deleteSharedChildMember = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        const memberId = req.params.id;
        const reason = req.body?.reason;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        if (actorRole !== Role.USER) {
            return res.status(403).json({
                success: false,
                message: "Access denied",
            });
        }
        if (typeof memberId !== "string" || !Types.ObjectId.isValid(memberId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid family member ID",
            });
        }
        if (typeof reason !== "string" || reason.trim().length < 3) {
            return res.status(400).json({
                success: false,
                message: "Deletion reason is required",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const self = await FamilyMember.findOne({
            linkedUserId: actor._id,
            isDeleted: false,
        })
            .select("_id ownerId")
            .lean();
        if (!self || self.ownerId.toString() === actorId) {
            return res.status(403).json({
                success: false,
                message: "No joined family tree access",
            });
        }
        const context = {
            ownerId: self.ownerId.toString(),
            actorId,
            actorRole,
            source: "CUSTOMER_SELF",
        };
        const deletedMember = await FamilyTreeService.deleteFamilyMember(context, memberId, reason.trim());
        return res.status(200).json({
            success: true,
            message: "Family member deleted successfully",
            deletedMember,
        });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : "Failed to delete family member";
        const status = message.includes("Not authorized") ? 403 : message === "Family member not found" ? 404 : 400;
        return res.status(status).json({
            success: false,
            message,
        });
    }
};
export const discoverExistingFamilyTrees = async (req, res) => {
    try {
        const actorId = req.user?.userId;
        const actorRole = req.user?.role;
        if (!actorId || !Types.ObjectId.isValid(actorId)) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        if (actorRole !== Role.USER) {
            return res.status(403).json({
                success: false,
                message: "Access denied",
            });
        }
        const actor = await User.findOne({
            _id: new Types.ObjectId(actorId),
            isActive: true,
            isOtpVerified: true,
        })
            .select("_id")
            .lean();
        if (!actor) {
            return res.status(403).json({
                success: false,
                message: "Verified active account required",
            });
        }
        const result = await FamilyTreeDiscoveryService.discover(actorId, {
            fatherName: req.body.fatherName,
            grandfatherName: req.body.grandfatherName,
            nativeVillage: req.body.nativeVillage,
        });
        return res.status(200).json({
            success: true,
            message: result.possibleMatchFound
                ? "Possible existing family trees found"
                : "No matching family trees found",
            ...result,
        });
    }
    catch (error) {
        const message = getErrorMessage(error, "Failed to discover existing family trees");
        const status = message.includes("only available before") ? 409 : getErrorStatusCode(error, 500);
        return res.status(status).json({
            success: false,
            message,
        });
    }
};
export const getDeletedFamilyMembers = async (req, res) => {
    try {
        const { context, customerAccess } = await resolveFamilyTreeMutationAccess(req);
        if (customerAccess?.type === "NONE") {
            throw new Error("Family tree not found");
        }
        if (context.delegatedCustomerId && customerAccess?.type === "MEMBER") {
            throw new Error("Not authorized to list deleted members through a joined member booking");
        }
        const isJoinedUser = FamilyTreeMemberAccessService.isJoinedUser(context);
        if (!isJoinedUser) {
            await FamilyTreeMemberAccessService.assertOwnerOnly(context);
        }
        const { search, relation, gender, lifeStatus, page, limit } = req.query;
        const filters = {
            page: typeof page === "number" ? page : typeof page === "string" ? Number(page) : 1,
            limit: typeof limit === "number" ? limit : typeof limit === "string" ? Number(limit) : 20,
        };
        if (typeof search === "string") {
            filters.search = search.trim();
        }
        if (typeof relation === "string") {
            filters.relation = relation;
        }
        if (typeof gender === "string") {
            filters.gender = gender;
        }
        if (typeof lifeStatus === "string") {
            filters.lifeStatus = lifeStatus;
        }
        const result = await FamilyTreeService.getDeletedFamilyMembers(context.ownerId, filters, context);
        const familyMembers = result.familyMembers.map((member) => ({
            ...member,
            permissions: {
                ...FamilyTreePermissionsService.emptyPermissions(),
                canView: true,
                canRestore: context.actorRole !== Role.COORDINATOR,
            },
        }));
        return res.status(200).json({
            success: true,
            message: "Deleted family members fetched successfully",
            ...result,
            familyMembers,
        });
    }
    catch (error) {
        return res.status(getErrorStatusCode(error, 500))
            .json({
            success: false,
            message: getErrorMessage(error, "Failed to fetch deleted family members"),
        });
    }
};
//# sourceMappingURL=family-tree-controllers.js.map