import { auditAdmin } from "../middleware/admin-audit.js";
import { Router } from "express";
import { body, param, query } from "express-validator";
import { addFamilyMember, addSharedFamilyMember, deleteFamilyMember, deleteSharedChildMember, discoverExistingFamilyTrees, exportFamilyMembersCsv, getDeletedFamilyMembers, getFamilyMemberActivities, getFamilyMemberById, getFamilyMembers, getFamilyTree, getFamilyTreeActivities, getSharedFamilyTree, getSharedFamilyTreeAccess, linkFamilyRelationship, restoreFamilyMember, unlinkFamilyRelationship, updateFamilyMember, updateSharedBranchMember, updateSharedSelfMember, } from "../controllers/family-tree-controllers.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { validate } from "../utils/validate.js";
import { Caste, FamilyLinkRelation, FamilyRelation, Gender, Gotra, MemberLifeStatus, } from "../types/enums.js";
import { Role } from "../types/rbac.js";
import { requireAdminPermission } from "../middleware/requireAdminPermission.js";
import { requirePermission } from "../middleware/rbac.js";
import { acceptFamilyTreeInvitation, activateFamilyTreeJoinRequest, createFamilyTreeInvitation, decideFamilyTreeJoinRequest, getFamilyTreeInvitationHistory, getFamilyTreeJoinRequestHistory, getPendingFamilyTreeInvitations, getPendingFamilyTreeJoinRequests, rejectFamilyTreeInvitation, requestDiscoveredFamilyTreeJoin, requestFamilyTreeJoin, validateFamilyTreeInvitation, } from "../controllers/family-tree-access-request.controller.js";
import { getAdminFamilyTreeLinkedUsers, getAdminFamilyTrees, } from "../controllers/family-tree-admin.controller.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";
const router = Router();
const requireResearchUpdateForRequest = (req, res, next) => req.body.researchRequestId !== undefined
    ? requirePermission("family_research.update")(req, res, next)
    : next();
const FAMILY_TREE_ACTIVITY_ACTIONS = [
    "MEMBER_ADDED",
    "MEMBER_UPDATED",
    "MEMBER_DELETED",
    "MEMBER_RESTORED",
    "RELATIONSHIP_LINKED",
    "RELATIONSHIP_UNLINKED",
];
const addFamilyMemberValidation = [
    body("fullName")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .notEmpty()
        .withMessage("Full name is required")
        .isString()
        .withMessage("Full name must be a string")
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage("Full name must be between 2 and 120 characters"),
    body("relation")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .notEmpty()
        .withMessage("Family relation is required")
        .isIn(Object.values(FamilyRelation))
        .withMessage("Invalid family relation"),
    body("gender")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isIn(Object.values(Gender))
        .withMessage("Invalid gender"),
    body("dob")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ checkFalsy: true })
        .isISO8601()
        .withMessage("DOB must be a valid date")
        .toDate(),
    body("lifeStatus")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isIn(Object.values(MemberLifeStatus))
        .withMessage("Invalid life status"),
    body("dateOfDeath")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ checkFalsy: true })
        .isISO8601()
        .withMessage("Date of death must be a valid date")
        .toDate(),
    body("relatedToMemberId")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ nullable: true, checkFalsy: true })
        .isMongoId()
        .withMessage("Invalid related family member ID"),
    body("relationshipToMember")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ nullable: true, checkFalsy: true })
        .isIn(Object.values(FamilyLinkRelation))
        .withMessage("Invalid relationship to family member"),
    body("nativeVillage")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isString()
        .withMessage("Native village must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("Native village cannot exceed 120 characters"),
    body("state")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isString()
        .withMessage("State must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("State cannot exceed 120 characters"),
    body("district")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isString()
        .withMessage("District must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("District cannot exceed 120 characters"),
    body("caste")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ nullable: true, checkFalsy: true })
        .isIn(Object.values(Caste))
        .withMessage("Invalid caste"),
    body("gotra")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ nullable: true, checkFalsy: true })
        .isIn(Object.values(Gotra))
        .withMessage("Invalid gotra"),
    body("designatedPandit")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isString()
        .withMessage("Designated pandit must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("Designated pandit cannot exceed 120 characters"),
    body("visitors")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isArray({ max: 100 })
        .withMessage("Visitors must be an array"),
    body("visitors.*")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isString()
        .withMessage("Visitor must be a string")
        .trim()
        .isLength({ min: 1, max: 120 })
        .withMessage("Visitor must be between 1 and 120 characters"),
    body("profileImage")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional({ nullable: true, checkFalsy: true })
        .isString()
        .withMessage("Profile image must be a string"),
    body("notes")
        .if((_value, { req }) => req.body.restoreMemberId === undefined)
        .optional()
        .isString()
        .withMessage("Notes must be a string")
        .trim()
        .isLength({ max: 1000 })
        .withMessage("Notes cannot exceed 1000 characters"),
    body("researchRequestId").optional().isMongoId(),
    body("researchAdminNotes").optional().isString().trim().isLength({ max: 5000 }),
    body("restoreMemberId")
        .optional()
        .isString()
        .withMessage("Restore member ID must be a string")
        .bail()
        .isMongoId()
        .withMessage("Invalid restore member ID"),
    body().custom((value, { req }) => {
        if (req.body.restoreMemberId !== undefined)
            return true;
        const dob = value.dob ? new Date(value.dob) : null;
        const dateOfDeath = value.dateOfDeath ? new Date(value.dateOfDeath) : null;
        if (dob && dob.getTime() > Date.now()) {
            throw new Error("DOB cannot be in the future");
        }
        if (dob && dateOfDeath && dateOfDeath < dob) {
            throw new Error("Date of death cannot be before DOB");
        }
        return true;
    }),
    body().custom((value, { req }) => {
        if (req.body.restoreMemberId !== undefined)
            return true;
        const isSelf = value.relation === FamilyRelation.SELF;
        const hasRelatedMember = value.relatedToMemberId != null && value.relatedToMemberId !== "";
        const hasRelationship = value.relationshipToMember != null && value.relationshipToMember !== "";
        if (isSelf && (hasRelatedMember || hasRelationship)) {
            throw new Error("SELF cannot have a relationship link during creation");
        }
        if (hasRelatedMember !== hasRelationship) {
            throw new Error("relatedToMemberId and relationshipToMember must be provided together");
        }
        return true;
    }),
    validate,
];
const updateFamilyMemberBodyValidation = [
    body("fullName")
        .optional()
        .isString()
        .withMessage("Full name must be a string")
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage("Full name must be between 2 and 120 characters"),
    body("gender").optional().isIn(Object.values(Gender)).withMessage("Invalid gender"),
    body("dob")
        .optional({ nullable: true, checkFalsy: true })
        .isISO8601()
        .withMessage("DOB must be a valid date")
        .toDate(),
    body("lifeStatus")
        .optional()
        .isIn(Object.values(MemberLifeStatus))
        .withMessage("Invalid life status"),
    body("dateOfDeath")
        .optional({ nullable: true, checkFalsy: true })
        .isISO8601()
        .withMessage("Date of death must be a valid date")
        .toDate(),
    body("nativeVillage")
        .optional()
        .isString()
        .withMessage("Native village must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("Native village cannot exceed 120 characters"),
    body("state")
        .optional()
        .isString()
        .withMessage("State must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("State cannot exceed 120 characters"),
    body("district")
        .optional()
        .isString()
        .withMessage("District must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("District cannot exceed 120 characters"),
    body("caste")
        .optional({ nullable: true, checkFalsy: true })
        .isIn(Object.values(Caste))
        .withMessage("Invalid caste"),
    body("gotra")
        .optional({ nullable: true, checkFalsy: true })
        .isIn(Object.values(Gotra))
        .withMessage("Invalid gotra"),
    body("designatedPandit")
        .optional()
        .isString()
        .withMessage("Designated pandit must be a string")
        .trim()
        .isLength({ max: 120 })
        .withMessage("Designated pandit cannot exceed 120 characters"),
    body("visitors").optional().isArray({ max: 100 }).withMessage("Visitors must be an array"),
    body("visitors.*")
        .optional()
        .isString()
        .withMessage("Visitor must be a string")
        .trim()
        .isLength({ min: 1, max: 120 })
        .withMessage("Visitor must be between 1 and 120 characters"),
    body("profileImage")
        .optional({ nullable: true, checkFalsy: true })
        .isString()
        .withMessage("Profile image must be a string"),
    body("notes")
        .optional()
        .isString()
        .withMessage("Notes must be a string")
        .trim()
        .isLength({ max: 1000 })
        .withMessage("Notes cannot exceed 1000 characters"),
    body().custom((value) => {
        const dob = value.dob ? new Date(value.dob) : null;
        const dateOfDeath = value.dateOfDeath ? new Date(value.dateOfDeath) : null;
        if (dob && dob.getTime() > Date.now()) {
            throw new Error("DOB cannot be in the future");
        }
        if (dob && dateOfDeath && dateOfDeath < dob) {
            throw new Error("Date of death cannot be before DOB");
        }
        return true;
    }),
    body().custom((value) => {
        if (value.lifeStatus === MemberLifeStatus.ALIVE && value.dateOfDeath) {
            throw new Error("Date of death cannot be provided for an alive member");
        }
        return true;
    }),
];
const updateFamilyMemberValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    ...updateFamilyMemberBodyValidation,
    validate,
];
const updateSharedSelfValidation = [...updateFamilyMemberBodyValidation, validate];
const familyMemberIdValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    validate,
];
const deleteFamilyMemberValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    body("reason")
        .notEmpty()
        .withMessage("Deletion reason is required")
        .isString()
        .withMessage("Deletion reason must be a string")
        .trim()
        .isLength({ min: 3, max: 500 })
        .withMessage("Deletion reason must be between 3 and 500 characters"),
    validate,
];
const getFamilyMembersValidation = [
    optionalSearchValidation("search", 120),
    query("relation")
        .optional()
        .isIn(Object.values(FamilyRelation))
        .withMessage("Invalid family relation"),
    query("gender").optional().isIn(Object.values(Gender)).withMessage("Invalid gender"),
    query("lifeStatus")
        .optional()
        .isIn(Object.values(MemberLifeStatus))
        .withMessage("Invalid life status"),
    query("page").optional().isInt({ min: 1 }).withMessage("Page must be at least 1").toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    validate,
];
const getFamilyTreeActivitiesValidation = [
    optionalSearchValidation("searchTerm", 120),
    query("action")
        .optional()
        .isIn(FAMILY_TREE_ACTIVITY_ACTIONS)
        .withMessage("Invalid family tree activity action"),
    query("familyMemberId").optional().isMongoId().withMessage("Invalid family member ID"),
    query("performedBy").optional().isMongoId().withMessage("Invalid performed-by user ID"),
    query("bookingId").optional().isMongoId().withMessage("Invalid booking ID"),
    query("page").optional().isInt({ min: 1 }).withMessage("Page must be at least 1").toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    validate,
];
const getFamilyMemberActivitiesValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    query("page").optional().isInt({ min: 1 }).withMessage("Page must be at least 1").toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    validate,
];
const familyTreeOwnerIdValidation = [
    param("ownerId")
        .notEmpty()
        .withMessage("Family tree owner ID is required")
        .isMongoId()
        .withMessage("Invalid family tree owner ID"),
    validate,
];
const restoreFamilyMemberValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    body("reason")
        .optional()
        .isString()
        .withMessage("Restore reason must be a string")
        .trim()
        .isLength({ min: 3, max: 500 })
        .withMessage("Restore reason must be between 3 and 500 characters"),
    validate,
];
const exportFamilyMembersValidation = [
    body("memberIds")
        .isArray({ min: 1, max: 1000 })
        .withMessage("memberIds must contain between 1 and 1000 family member IDs"),
    body("memberIds.*")
        .isString()
        .withMessage("Each memberId must be a string")
        .bail()
        .isMongoId()
        .withMessage("Each memberId must be a valid MongoDB ID"),
    body("memberIds").custom((memberIds) => {
        if (!Array.isArray(memberIds)) {
            return true;
        }
        // Individual validators handle invalid values.
        if (memberIds.some((id) => typeof id !== "string")) {
            return true;
        }
        const normalizedIds = memberIds.map((id) => id.toLowerCase());
        const uniqueIds = new Set(normalizedIds);
        if (uniqueIds.size !== memberIds.length) {
            throw new Error("Duplicate family member IDs are not allowed");
        }
        return true;
    }),
    validate,
];
const linkFamilyRelationshipValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    body("relatedToMemberId")
        .notEmpty()
        .withMessage("Related family member ID is required")
        .isMongoId()
        .withMessage("Invalid related family member ID"),
    body("relationshipToMember")
        .notEmpty()
        .withMessage("Relationship is required")
        .isIn(Object.values(FamilyLinkRelation))
        .withMessage("Invalid relationship"),
    validate,
];
const unlinkFamilyRelationshipValidation = [
    param("id")
        .notEmpty()
        .withMessage("Family member ID is required")
        .isMongoId()
        .withMessage("Invalid family member ID"),
    param("relatedMemberId")
        .notEmpty()
        .withMessage("Related family member ID is required")
        .isMongoId()
        .withMessage("Invalid related family member ID"),
    body("relationshipToMember")
        .notEmpty()
        .withMessage("Relationship is required")
        .isIn(Object.values(FamilyLinkRelation))
        .withMessage("Invalid relationship"),
    validate,
];
const createInvitationValidation = [
    body("familyMemberId").isMongoId(),
    body("email").optional().isEmail().trim().toLowerCase(),
    body("phoneNumber").optional().isString().trim().notEmpty(),
    body().custom((value) => {
        if (!value.email && !value.phoneNumber) {
            throw new Error("Email or phone number is required");
        }
        return true;
    }),
    validate,
];
const invitationTokenParamValidation = [
    param("token")
        .trim()
        .isString()
        .matches(/^[a-f0-9]{64}$/i)
        .withMessage("Invalid invitation token"),
    validate,
];
const acceptInvitationValidation = [
    body("invitationToken")
        .optional()
        .isString()
        .withMessage("Invitation token must be a string")
        .bail()
        .matches(/^[a-f0-9]{64}$/)
        .withMessage("Invalid invitation token"),
    body("requestId")
        .optional()
        .isString()
        .withMessage("Request ID must be a string")
        .bail()
        .isMongoId()
        .withMessage("Invalid invitation request ID"),
    body().custom((value) => {
        const hasToken = value?.invitationToken !== undefined;
        const hasRequestId = value?.requestId !== undefined;
        if (hasToken === hasRequestId) {
            throw new Error("Provide either invitationToken or requestId");
        }
        return true;
    }),
    validate,
];
const rejectInvitationValidation = [
    body("requestId")
        .notEmpty()
        .withMessage("Invitation request ID is required")
        .bail()
        .isMongoId()
        .withMessage("Invalid invitation request ID"),
    validate,
];
const invitationHistoryValidation = [
    optionalSearchValidation("searchTerm", 120),
    query("direction")
        .optional()
        .isIn(["ALL", "INCOMING", "OUTGOING"])
        .withMessage("Invalid invitation direction"),
    query("status")
        .optional()
        .isIn(["ALL", "PENDING", "APPROVED", "REJECTED", "EXPIRED"])
        .withMessage("Invalid invitation status"),
    query("page").optional().isInt({ min: 1 }).withMessage("Invalid page number"),
    query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("Invalid limit"),
    validate,
];
const requestJoinValidation = [
    body("treeOwnerId").isMongoId(),
    body("familyMemberId").isMongoId(),
    validate,
];
const joinRequestIdValidation = [param("requestId").isMongoId(), validate];
const decideJoinValidation = [
    param("requestId").isMongoId(),
    body("familyMemberId").optional().isMongoId().withMessage("Invalid familyMemberId"),
    body("decision").isIn(["APPROVED", "REJECTED"]),
    validate,
];
const discoverFamilyTreeValidation = [
    body("fatherName")
        .isString()
        .withMessage("Father name must be a string")
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage("Father name must contain 2 to 120 characters"),
    body("grandfatherName")
        .isString()
        .withMessage("Grandfather name must be a string")
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage("Grandfather name must contain 2 to 120 characters"),
    body("nativeVillage")
        .optional()
        .isString()
        .withMessage("Native village must be a string")
        .trim()
        .isLength({ min: 2, max: 120 })
        .withMessage("Native village must contain 2 to 120 characters"),
    validate,
];
const discoveredJoinRequestValidation = [
    body("discoveryToken")
        .isString()
        .matches(/^[a-f0-9]{64}$/)
        .withMessage("Invalid discovery token"),
    validate,
];
const joinRequestHistoryValidation = [
    optionalSearchValidation("searchTerm", 120),
    query("direction")
        .optional()
        .isString()
        .isIn(["ALL", "INCOMING", "OUTGOING"])
        .withMessage("Invalid direction"),
    query("status")
        .optional()
        .isString()
        .isIn(["ALL", "PENDING", "APPROVED", "REJECTED"])
        .withMessage("Invalid status"),
    query("page").optional().isString().isInt({ min: 1 }).withMessage("Invalid page"),
    query("limit")
        .optional()
        .isString()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100"),
    validate,
];
const pendingAccessRequestValidation = [optionalSearchValidation("searchTerm", 120), validate];
const getAdminFamilyTreesValidation = [
    query("page")
        .optional()
        .isInt({ min: 1, max: 100000 })
        .withMessage("Invalid page number")
        .toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    optionalSearchValidation("search", 120),
    query("treeType")
        .optional()
        .isIn(["ALL", "INDIVIDUAL", "SHARED"])
        .withMessage("Invalid family tree type"),
    validate,
];
router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
});
router.use(authenticate);
router.post("/discover", authorizeRoles(Role.USER), discoverFamilyTreeValidation, discoverExistingFamilyTrees);
router.post("/join-requests/discovered", authorizeRoles(Role.USER), discoveredJoinRequestValidation, requestDiscoveredFamilyTreeJoin);
// FAMILY TREE INVITATIONS
router.post("/invitations", authorizeRoles(Role.USER), createInvitationValidation, createFamilyTreeInvitation);
router.get("/invitations/pending", authorizeRoles(Role.USER), pendingAccessRequestValidation, getPendingFamilyTreeInvitations);
router.get("/invitations/validate/:token", authorizeRoles(Role.USER), invitationTokenParamValidation, validateFamilyTreeInvitation);
router.post("/invitations/accept", authorizeRoles(Role.USER), acceptInvitationValidation, acceptFamilyTreeInvitation);
router.post("/invitations/reject", authorizeRoles(Role.USER), rejectInvitationValidation, rejectFamilyTreeInvitation);
router.get("/invitations/history", authorizeRoles(Role.USER), invitationHistoryValidation, getFamilyTreeInvitationHistory);
// FAMILY TREE JOIN REQUESTS
router.post("/join-requests", authorizeRoles(Role.USER), requestJoinValidation, requestFamilyTreeJoin);
router.get("/join-requests/pending", authorizeRoles(Role.USER), pendingAccessRequestValidation, getPendingFamilyTreeJoinRequests);
router.get("/join-requests/history", authorizeRoles(Role.USER), joinRequestHistoryValidation, getFamilyTreeJoinRequestHistory);
router.patch("/join-requests/:requestId/decision", authorizeRoles(Role.USER), decideJoinValidation, decideFamilyTreeJoinRequest);
router.post("/join-requests/:requestId/activate", authorizeRoles(Role.USER), joinRequestIdValidation, activateFamilyTreeJoinRequest);
// ADMIN - FAMILY TREE MANAGEMENT
router.get("/admin/trees", authorizeRoles(Role.ADMIN), requirePermission("family_tree.read_any"), getAdminFamilyTreesValidation, getAdminFamilyTrees);
router.get("/admin/trees/:ownerId/linked-users", authorizeRoles(Role.ADMIN), requirePermission("family_tree.read_any"), familyTreeOwnerIdValidation, getAdminFamilyTreeLinkedUsers);
// AUTHENTICATED USER - OWN FAMILY TREE
router.get("/shared/access", authorizeRoles(Role.USER), getSharedFamilyTreeAccess);
router.get("/shared/get-family-tree", authorizeRoles(Role.USER), getSharedFamilyTree);
router.patch("/shared/update-self", authorizeRoles(Role.USER), updateSharedSelfValidation, updateSharedSelfMember);
router.post("/shared/add-member", authorizeRoles(Role.USER), addFamilyMemberValidation, addSharedFamilyMember);
router.patch("/shared/update-member/:id", authorizeRoles(Role.USER), updateFamilyMemberValidation, updateSharedBranchMember);
router.delete("/shared/delete-child/:id", authorizeRoles(Role.USER), deleteFamilyMemberValidation, deleteSharedChildMember);
router.post("/add-member", authorizeRoles(Role.USER), addFamilyMemberValidation, addFamilyMember);
router.get("/get-family-tree", authorizeRoles(Role.USER), getFamilyTree);
router.get("/get-members", authorizeRoles(Role.USER), getFamilyMembersValidation, getFamilyMembers);
router.get("/get-deleted-members", authorizeRoles(Role.USER), getFamilyMembersValidation, getDeletedFamilyMembers);
router.get("/activities", authorizeRoles(Role.USER), getFamilyTreeActivitiesValidation, getFamilyTreeActivities);
router.post("/export", authorizeRoles(Role.USER), exportFamilyMembersValidation, exportFamilyMembersCsv);
// AUTHENTICATED USER - MEMBER-SPECIFIC ROUTES
// More specific member activity route first.
router.get("/get-member/:id/activities", authorizeRoles(Role.USER), getFamilyMemberActivitiesValidation, getFamilyMemberActivities);
router.get("/get-member/:id", authorizeRoles(Role.USER), familyMemberIdValidation, getFamilyMemberById);
router.post("/family-members/:id/relationships", authorizeRoles(Role.USER), linkFamilyRelationshipValidation, linkFamilyRelationship);
router.patch("/update-member/:id", authorizeRoles(Role.USER), updateFamilyMemberValidation, updateFamilyMember);
router.patch("/restore-member/:id", authorizeRoles(Role.USER), restoreFamilyMemberValidation, restoreFamilyMember);
router.delete("/delete-member/:id", authorizeRoles(Role.USER), deleteFamilyMemberValidation, deleteFamilyMember);
router.delete("/family-members/:id/relationships/:relatedMemberId", authorizeRoles(Role.USER), unlinkFamilyRelationshipValidation, unlinkFamilyRelationship);
// ADMIN / COORDINATOR - USER FAMILY TREE
router.post("/users/:ownerId/add-member", auditAdmin("admin.family_tree.add_family_member", "family_tree", "ownerId"), authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.create_any"), familyTreeOwnerIdValidation, addFamilyMemberValidation, requireResearchUpdateForRequest, addFamilyMember);
router.post("/users/:ownerId/export", auditAdmin("admin.family_tree.export_family_members_csv", "family_tree", "ownerId"), authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), requireAdminPermission("family_tree.export_any"), familyTreeOwnerIdValidation, exportFamilyMembersValidation, exportFamilyMembersCsv);
router.post("/users/:ownerId/family-members/:id/relationships", auditAdmin("admin.family_tree.link_family_relationship", "family_tree", "id"), authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.update_any"), familyTreeOwnerIdValidation, linkFamilyRelationshipValidation, linkFamilyRelationship);
router.get("/users/:ownerId/get-family-tree", authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), familyTreeOwnerIdValidation, getFamilyTree);
router.get("/users/:ownerId/get-members", authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), familyTreeOwnerIdValidation, getFamilyMembersValidation, getFamilyMembers);
router.get("/users/:ownerId/get-deleted-members", authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), familyTreeOwnerIdValidation, getFamilyMembersValidation, getDeletedFamilyMembers);
router.get("/users/:ownerId/activities", authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), familyTreeOwnerIdValidation, getFamilyTreeActivitiesValidation, getFamilyTreeActivities);
// ADMIN / COORDINATOR - MEMBER-SPECIFIC ROUTES
// Keep the more-specific activity route before the generic member detail route.
router.get("/users/:ownerId/get-member/:id/activities", authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), familyTreeOwnerIdValidation, getFamilyMemberActivitiesValidation, getFamilyMemberActivities);
router.get("/users/:ownerId/get-member/:id", authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.read_any"), familyTreeOwnerIdValidation, familyMemberIdValidation, getFamilyMemberById);
router.patch("/users/:ownerId/update-member/:id", auditAdmin("admin.family_tree.update_family_member", "family_tree", "id"), authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.update_any"), familyTreeOwnerIdValidation, updateFamilyMemberValidation, updateFamilyMember);
router.patch("/users/:ownerId/restore-member/:id", auditAdmin("admin.family_tree.restore_family_member", "family_tree", "id"), authorizeRoles(Role.ADMIN), requirePermission("family_tree.restore_any"), familyTreeOwnerIdValidation, restoreFamilyMemberValidation, restoreFamilyMember);
router.delete("/users/:ownerId/delete-member/:id", auditAdmin("admin.family_tree.delete_family_member", "family_tree", "id"), authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.delete_any"), familyTreeOwnerIdValidation, deleteFamilyMemberValidation, deleteFamilyMember);
router.delete("/users/:ownerId/family-members/:id/relationships/:relatedMemberId", auditAdmin("admin.family_tree.unlink_family_relationship", "family_tree", "id"), authorizeRoles(Role.ADMIN, Role.COORDINATOR), requireAdminPermission("family_tree.update_any"), familyTreeOwnerIdValidation, unlinkFamilyRelationshipValidation, unlinkFamilyRelationship);
export default router;
//# sourceMappingURL=family-tree.routes.js.map