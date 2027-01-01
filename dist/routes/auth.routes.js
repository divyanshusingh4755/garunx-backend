import { sendContactOtp, resendContactOtp, verifyContactOtp, } from "../controllers/contact-verification.controller.js";
import { invalidateAuthorizationShadow } from "../middleware/authorization-invalidation.js";
import { auditAdmin } from "../middleware/admin-audit.js";
import rateLimit from "express-rate-limit";
import { Router } from "express";
import { body, param, query } from "express-validator";
import { Role } from "../types/rbac.js";
import { login, register, resendOtp, verifyOtp, refreshToken, logout, forgotPassword, resetPassword, getUserById, getAllUsers, deactivateUser, completeProfile, updateProfile, uploadSingle, uploadMutliple, getUserByEmailOrPhone, submitVerificationDocuments, approveOrRejectDocs, changePassword, socialAuth, updateCoordinatorAvailability, getCurrentUser, updateCoordinatorSettings, updateServiceableLocations, getCoordinators, getCoordinatorById, updateCoordinatorApproval, createAdmin, exportUsersCsv, coordinatorUnavailableDates, exportAdminUsersCsv, getAllAdminUsers, updateAdminProfile, updateAdminStatus, } from "../controllers/auth.controllers.js";
import { authRateLimiter, otpRateLimiter, passwordResetRateLimiter } from "../utils/rateLimiter.js";
import { authenticate, optionalAuthenticate } from "../middleware/authenticate.js";
import { upload } from "../middleware/upload.js";
import { ApprovalStatus, AvailabilityStatus, Caste, Gender, Gotra, VerificationStatus, } from "../types/enums.js";
import { validate } from "../utils/validate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { requirePermission } from "../middleware/rbac.js";
import { decideAdminApplication, listAdminApplications, submitAdminApplication, } from "../controllers/admin-application.controller.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";
import { ADMIN_USER_EXPORT_COLUMNS } from "../services/auth.service.js";
import { requireAccountPermission } from "../middleware/account-rbac.js";
const router = Router();
// Validation Middleware
const registerValidation = [
    body("userEmail")
        .optional()
        .isString()
        .bail()
        .isEmail()
        .withMessage("Please enter a valid email address")
        .normalizeEmail(),
    body("phoneNumber")
        .optional()
        .isString()
        .bail()
        .matches(/^(?:\+91|91)?[6-9]\d{9}$/)
        .withMessage("Enter valid Indian Phone Number"),
    body("role")
        .isString()
        .bail()
        .notEmpty()
        .withMessage("Role is required")
        .isIn([Role.USER, Role.COORDINATOR])
        .withMessage("Registration is only allowed for USER or COORDINATOR"),
    body("password")
        .optional()
        .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 0,
    })
        .withMessage("Password must be at least 8 characters long and include uppercase, lowercase, and a number."),
    body().custom(({ userEmail, phoneNumber }) => {
        if (Boolean(userEmail) === Boolean(phoneNumber)) {
            throw new Error("Provide exactly one email or phone number for registration");
        }
        return true;
    }),
    validate,
];
const socialRegisterValidation = [
    body("email")
        .optional()
        .isString()
        .bail()
        .isEmail()
        .withMessage("Please enter a valid email address"),
    body("role")
        .notEmpty()
        .withMessage("Role is required")
        .isIn([Role.USER, Role.COORDINATOR])
        .withMessage("Registration is only allowed for USER or COORDINATOR"),
    body("idToken")
        .isString()
        .bail()
        .isLength({ min: 1, max: 16384 })
        .withMessage("Invalid Google ID token"),
    validate,
];
const profileValidation = [
    body("registrationToken")
        .optional()
        .isString()
        .bail()
        .matches(/^[a-f0-9]{64}$/)
        .withMessage("Invalid registration token"),
    body("userId")
        .isString()
        .bail()
        .notEmpty()
        .withMessage("User ID is required")
        .isMongoId()
        .withMessage("Invalid User ID format"),
    body("fullName")
        .notEmpty()
        .withMessage("Full name is required")
        .isString()
        .trim()
        .isLength({ min: 2 })
        .withMessage("Full name must be at least 2 characters"),
    body("email")
        .optional()
        .isString()
        .bail()
        .isEmail()
        .withMessage("Please enter a valid email address")
        .normalizeEmail(),
    body("phoneNumber")
        .optional()
        .isString()
        .bail()
        .matches(/^(?:\+91|91)?[6-9]\d{9}$/)
        .withMessage("Enter valid Indian Phone Number"),
    body("password")
        .optional()
        .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 0,
    })
        .withMessage("Password must be at least 8 characters long and include uppercase, lowercase, and a number."),
    body("dob").optional().isISO8601().withMessage("DOB must be a valid date (YYYY-MM-DD)").toDate(),
    body("gender").optional().isIn(Object.values(Gender)).withMessage("Invalid gender"),
    body("caste").optional().isIn(Object.values(Caste)).withMessage("Invalid caste"),
    body("gotra").optional().isIn(Object.values(Gotra)).withMessage("Invalid gotra"),
    body("referralCode").optional().isString().trim().toUpperCase(),
    validate,
];
const updateProfileValidation = [
    body("fullName")
        .optional()
        .trim()
        .isLength({ min: 2 })
        .withMessage("Full name must be at least 2 characters"),
    body("dob").optional().isISO8601().withMessage("Invalid date of birth").toDate(),
    body("gender").optional().isIn(Object.values(Gender)).withMessage("Invalid gender"),
    body("profileImage").optional().isURL().withMessage("Profile image must be a valid URL"),
    body("savedLocations").optional().isArray().withMessage("Saved locations must be an array"),
    body("savedLocations.*")
        .optional()
        .isString()
        .trim()
        .notEmpty()
        .withMessage("Saved location cannot be empty"),
    validate,
];
const documentUploadValidation = [
    body().custom((value) => {
        if (!value.aadharCard && !value.panCard && !value.bankPassbook) {
            throw new Error("At least one document must be provided");
        }
        return true;
    }),
    body("aadharCard").optional().isString().withMessage("Invalid Aadhar document"),
    body("panCard").optional().isString().withMessage("Invalid PAN document"),
    body("bankPassbook").optional().isString().withMessage("Invalid passbook image format"),
    body("accountNumber")
        .if(body("bankPassbook").exists({ checkFalsy: true }))
        .notEmpty()
        .withMessage("Account number is required when uploading bank passbook")
        .isNumeric()
        .withMessage("Account number must contain only digits"),
    body("accountName")
        .if(body("bankPassbook").exists({ checkFalsy: true }))
        .notEmpty()
        .withMessage("Account holder name is required")
        .trim(),
    body("bankName")
        .if(body("bankPassbook").exists({ checkFalsy: true }))
        .notEmpty()
        .withMessage("Bank name is required")
        .trim(),
    body("ifscCode")
        .if(body("bankPassbook").exists({ checkFalsy: true }))
        .notEmpty()
        .withMessage("IFSC code is required")
        .toUpperCase()
        .matches(/^[A-Z]{4}0[A-Z0-9]{6}$/)
        .withMessage("Invalid IFSC code format"),
    validate,
];
const verificationStatusValidation = [
    body("userId")
        .notEmpty()
        .withMessage("User ID is required")
        .isMongoId()
        .withMessage("Invalid user ID"),
    body("type").isIn(["document", "bank"]).withMessage("Type must be document or bank"),
    body("status")
        .isIn([VerificationStatus.APPROVED, VerificationStatus.REJECTED])
        .withMessage("Status must be APPROVED or REJECTED"),
    body("rejectionReason")
        .if(body("status").equals(VerificationStatus.REJECTED))
        .notEmpty()
        .withMessage("Rejection reason is required")
        .trim()
        .isLength({ min: 3, max: 500 }),
    validate,
];
export const coordinatorIdValidation = [
    param("coordinatorId")
        .notEmpty()
        .withMessage("Coordinator ID is required")
        .isMongoId()
        .withMessage("Invalid coordinator ID"),
    validate,
];
export const coordinatorApprovalValidation = [
    param("coordinatorId")
        .notEmpty()
        .withMessage("Coordinator ID is required")
        .isMongoId()
        .withMessage("Invalid coordinator ID"),
    body("status")
        .notEmpty()
        .withMessage("Approval status is required")
        .isIn(Object.values(ApprovalStatus))
        .withMessage("Invalid approval status"),
    body("rejectionReason")
        .if(body("status").equals(ApprovalStatus.REJECTED))
        .notEmpty()
        .withMessage("Rejection reason is required")
        .isString()
        .trim()
        .isLength({ min: 3, max: 500 })
        .withMessage("Rejection reason must be between 3 and 500 characters"),
    validate,
];
export const coordinatorAvailabilityValidation = [
    body("availabilityStatus")
        .notEmpty()
        .withMessage("Availability status is required")
        .isIn(Object.values(AvailabilityStatus))
        .withMessage("Invalid availability status"),
    validate,
];
export const coordinatorSettingsValidation = [
    body("maxDailyBookings")
        .optional()
        .isInt({ min: 1, max: 50 })
        .withMessage("Maximum daily bookings must be between 1 and 50")
        .toInt(),
    body("autoAssignmentEnabled")
        .optional()
        .isBoolean()
        .withMessage("autoAssignmentEnabled must be boolean")
        .toBoolean(),
    body().custom((value) => {
        if (value.maxDailyBookings === undefined && value.autoAssignmentEnabled === undefined) {
            throw new Error("At least one coordinator setting is required");
        }
        return true;
    }),
    validate,
];
export const serviceableLocationsValidation = [
    body("serviceableLocations").isArray().withMessage("serviceableLocations must be an array"),
    body("serviceableLocations.*.locationId")
        .notEmpty()
        .withMessage("Location ID is required")
        .isMongoId()
        .withMessage("Invalid location ID"),
    body("serviceableLocations.*.caste").optional().isArray().withMessage("Caste must be an array"),
    body("serviceableLocations.*.caste.*")
        .optional()
        .isIn(Object.values(Caste))
        .withMessage("Invalid caste"),
    body("serviceableLocations.*.gotra").optional().isArray().withMessage("Gotra must be an array"),
    body("serviceableLocations.*.gotra.*")
        .optional()
        .isIn(Object.values(Gotra))
        .withMessage("Invalid gotra"),
    body("serviceableLocations").custom((locations) => {
        const locationIds = locations.map((location) => location.locationId);
        if (new Set(locationIds).size !== locationIds.length) {
            throw new Error("Duplicate serviceable locations are not allowed");
        }
        return true;
    }),
    validate,
];
export const coordinatorListValidation = [
    query("page").optional().isInt({ min: 1 }).withMessage("Page must be at least 1").toInt(),
    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("Limit must be between 1 and 100")
        .toInt(),
    query("approvalStatus")
        .optional()
        .isIn(Object.values(ApprovalStatus))
        .withMessage("Invalid approval status"),
    query("availabilityStatus")
        .optional()
        .isIn(Object.values(AvailabilityStatus))
        .withMessage("Invalid availability status"),
    query("locationId").optional().isMongoId().withMessage("Invalid location ID"),
    query("caste").optional().isIn(Object.values(Caste)).withMessage("Invalid caste"),
    query("gotra").optional().isIn(Object.values(Gotra)).withMessage("Invalid gotra"),
    query("autoAssignmentEnabled")
        .optional()
        .isBoolean()
        .withMessage("autoAssignmentEnabled must be boolean")
        .toBoolean(),
    query("minimumRating")
        .optional()
        .isFloat({ min: 0, max: 5 })
        .withMessage("Minimum rating must be between 0 and 5")
        .toFloat(),
    optionalSearchValidation("search", 100),
    query("sortBy")
        .optional()
        .isIn(["createdAt", "fullName", "averageRating", "totalCompletedBookings", "acceptanceRate"])
        .withMessage("Invalid sort field"),
    query("sortOrder").optional().isIn(["asc", "desc"]).withMessage("Sort order must be asc or desc"),
    validate,
];
const verifyOtpValidation = [
    body("role").optional().isString().bail().isIn(Object.values(Role)).withMessage("Invalid role"),
    body("otp")
        .isString()
        .bail()
        .matches(/^\d{6}$/)
        .withMessage("OTP must be 6 digits"),
    body().custom(({ userId, email }) => {
        if (!userId && !email)
            throw new Error("User ID or email is required");
        if (userId && email)
            throw new Error("Provide either User ID or email, not both");
        return true;
    }),
    body("userId").optional().isString().bail().isMongoId().withMessage("Invalid User ID"),
    body("email").optional().isString().bail().isEmail().normalizeEmail(),
    validate,
];
const resendOtpValidation = [
    body().custom(({ userId, email, role }) => {
        if (!userId && !email)
            throw new Error("User ID or email is required");
        if (userId && email)
            throw new Error("Provide either User ID or email, not both");
        if (email && !role)
            throw new Error("Role is required for password reset OTP");
        return true;
    }),
    body("userId").optional().isString().bail().isMongoId().withMessage("Invalid User ID"),
    body("email").optional().isString().bail().isEmail().normalizeEmail(),
    body("role").optional().isString().bail().isIn(Object.values(Role)).withMessage("Invalid role"),
    validate,
];
const loginValidation = [
    body("identifier").notEmpty().withMessage("Email or phone number is required").isString().trim(),
    body("password").notEmpty().withMessage("Password is required"),
    body("role")
        .notEmpty()
        .withMessage("Role is required")
        .isIn(Object.values(Role))
        .withMessage("Invalid role"),
    validate,
];
const forgotPasswordValidation = [
    body("email").isString().bail().isEmail().withMessage("Valid email is required").normalizeEmail(),
    body("role")
        .isString()
        .bail()
        .notEmpty()
        .withMessage("Role is required")
        .isIn(Object.values(Role))
        .withMessage("Invalid role"),
    validate,
];
const resetPasswordValidation = [
    body("resetToken")
        .isString()
        .bail()
        .matches(/^[a-f0-9]{64}$/)
        .withMessage("Valid reset token required"),
    body("userId").isString().bail().isMongoId().withMessage("Invalid User ID"),
    body("newPassword")
        .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 0,
    })
        .withMessage("Password must be at least 8 characters and include uppercase, lowercase, and a number"),
    validate,
];
const changePasswordValidation = [
    body("oldPassword").notEmpty().withMessage("Current password is required"),
    body("newPassword")
        .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 0,
    })
        .withMessage("Password must be at least 8 characters and include uppercase, lowercase, and a number"),
    validate,
];
const createAdminValidation = [
    body("fullName")
        .trim()
        .notEmpty()
        .withMessage("Full name is required")
        .isLength({ min: 2, max: 100 })
        .withMessage("Full name must be between 2 and 100 characters"),
    body("email")
        .trim()
        .notEmpty()
        .withMessage("Email is required")
        .isEmail()
        .withMessage("Please enter a valid email address")
        .normalizeEmail(),
    body("password")
        .notEmpty()
        .withMessage("Password is required")
        .isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 0,
    })
        .withMessage("Password must be at least 8 characters and include uppercase, lowercase, and a number"),
    body("phoneNumber")
        .optional()
        .isMobilePhone("en-IN")
        .withMessage("Enter valid Indian Phone Number"),
    validate,
];
const exportUsersValidation = [
    body("userIds")
        .isArray({ min: 1, max: 1000 })
        .withMessage("userIds must contain between 1 and 1000 user IDs"),
    body("userIds.*").isMongoId().withMessage("Each userId must be a valid MongoDB ID"),
    validate,
];
const exportAdminUsersValidation = [
    body("userIds")
        .isArray({
        min: 1,
        max: 1000,
    })
        .withMessage("userIds must contain between 1 and 1000 user IDs"),
    body("userIds.*")
        .isString()
        .bail()
        .isMongoId()
        .withMessage("Each userId must be a valid MongoDB ID"),
    body("columns")
        .optional()
        .isArray({
        min: 1,
        max: ADMIN_USER_EXPORT_COLUMNS.length,
    })
        .withMessage("Invalid number of export columns"),
    body("columns.*")
        .isString()
        .bail()
        .isIn([...ADMIN_USER_EXPORT_COLUMNS])
        .withMessage("Invalid export column"),
    validate,
];
const coordinatorUnavailableDatesValidation = [
    body("unavailableDates").isArray().withMessage("unavailableDates must be an array"),
    body("unavailableDates.*")
        .isString()
        .withMessage("Each unavailable date must be string")
        .matches(/^\d{4}-\d{2}-\d{2}$/)
        .withMessage("Each unavailable date must be in YYYY-MM-DD format")
        .custom((value) => {
        const date = new Date(`${value}T00:00:00.000z`);
        if (Number.isNaN(date.getTime())) {
            throw new Error(`Invalid unavailable date: ${value}`);
        }
        // Prevent invalid calender dates such as 2026-02-31
        if (date.toISOString().slice(0, 10) !== value) {
            throw new Error(`Invalid calender date:${value}`);
        }
        return true;
    }),
    body("unavailableDates").custom((dates) => {
        if (!Array.isArray(dates)) {
            return true;
        }
        const unqiueDates = new Set(dates);
        if (unqiueDates.size !== dates.length) {
            throw new Error("Duplicate unavailable dates are not allowed");
        }
        return true;
    }),
    validate,
];
const publicAdminApplicationValidation = [
    body("fullName").isString().trim().isLength({ min: 2, max: 100 }),
    body("email").isEmail().normalizeEmail(),
    body("phoneNumber").optional().isMobilePhone("en-IN"),
    body("password").isStrongPassword({
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 0,
    }),
    validate,
];
const adminApplicationDecisionValidation = [
    param("id").isMongoId(),
    body("decision").isIn(["APPROVED", "REJECTED"]),
    validate,
];
// PUBLIC AUTH
router.post("/register", otpRateLimiter, registerValidation, register);
router.post("/verify-otp", otpRateLimiter, verifyOtpValidation, verifyOtp);
router.post("/resend-otp", otpRateLimiter, resendOtpValidation, resendOtp);
router.post("/login", authRateLimiter, loginValidation, login);
router.post("/social", authRateLimiter, socialRegisterValidation, socialAuth);
router.post("/refresh-token", refreshToken);
router.post("/logout", logout);
// Admin Application
router.get("/admin", authenticate, authorizeRoles(Role.ADMIN), requirePermission("admin.read"), optionalSearchValidation("search", 100), validate, getAllAdminUsers);
router.post("/admin/applications", authRateLimiter, publicAdminApplicationValidation, submitAdminApplication);
router.get("/admin/applications", authenticate, authorizeRoles(Role.ADMIN), requirePermission("admin.create"), query("status")
    .optional()
    .isString()
    .bail()
    .isIn(["PENDING", "APPROVED", "REJECTED"])
    .withMessage("Invalid application status"), query("page").optional().isInt({ min: 1, max: 1000000 }).withMessage("Invalid page number"), query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("Limit must be between 1 and 100"), query("searchTerm")
    .optional()
    .custom((value) => typeof value === "string")
    .withMessage("searchTerm must be a string")
    .bail()
    .trim()
    .isLength({ max: 100 })
    .withMessage("searchTerm cannot exceed 100 characters"), validate, listAdminApplications);
router.patch("/admin/applications/:id/decision", authenticate, auditAdmin("admin.auth.decide_admin_application", "auth", "id"), authorizeRoles(Role.ADMIN), requirePermission("admin.create"), adminApplicationDecisionValidation, decideAdminApplication);
// PASSWORD RECOVERY
router.post("/forgot-password", passwordResetRateLimiter, forgotPasswordValidation, forgotPassword);
router.post("/reset-password", passwordResetRateLimiter, resetPasswordValidation, resetPassword);
// PROFILE COMPLETION
router.patch("/complete-profile", optionalAuthenticate, profileValidation, completeProfile);
// Verified secondary contact management (account owner only).
const contactRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many contact verification requests; please try again later.",
    },
});
const contactNoStore = (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
};
const contactAccess = [
    contactNoStore,
    authenticate,
    authorizeRoles(Role.USER, Role.COORDINATOR),
    contactRateLimiter,
];
router.post("/contact/send-otp", ...contactAccess, [
    body("type").isIn(["EMAIL", "PHONE"]).withMessage("Invalid contact type"),
    body("email")
        .optional()
        .isString()
        .bail()
        .trim()
        .isEmail()
        .withMessage("Invalid email address"),
    body("phoneNumber")
        .optional()
        .isString()
        .bail()
        .matches(/^(?:\+91|91)?[6-9]\d{9}$/)
        .withMessage("Invalid Indian phone number"),
    body("currentPassword")
        .optional()
        .isString()
        .bail()
        .isLength({ min: 1, max: 256 })
        .withMessage("Invalid current password"),
    body("proofType")
        .optional()
        .isIn(["EMAIL", "PHONE"])
        .withMessage("Invalid current contact type"),
    body().custom(({ type, email, phoneNumber, currentPassword, proofType }) => {
        if (type === "EMAIL" ? !email || phoneNumber !== undefined : !phoneNumber || email !== undefined)
            throw new Error("Provide exactly one contact matching the type");
        if (currentPassword !== undefined && proofType !== undefined)
            throw new Error("Select either current password or existing contact proof");
        return true;
    }),
    validate,
], sendContactOtp);
router.post("/contact/resend-otp", ...contactAccess, [body("requestId").isUUID(4).withMessage("Invalid verification request ID"), validate], resendContactOtp);
router.post("/contact/verify-otp", ...contactAccess, [
    body("requestId").isUUID(4).withMessage("Invalid verification request ID"),
    body("otp")
        .isString()
        .bail()
        .matches(/^\d{6}$/)
        .withMessage("OTP must be 6 digits"),
    body("currentContactOtp")
        .optional()
        .isString()
        .bail()
        .matches(/^\d{6}$/)
        .withMessage("Current contact OTP must be 6 digits"),
    validate,
], verifyContactOtp);
// CURRENT AUTHENTICATED USER
router.get("/me", authenticate, getCurrentUser);
router.patch("/update-profile", authenticate, updateProfileValidation, updateProfile);
router.post("/change-password", authenticate, changePasswordValidation, changePassword);
router.patch("/upload-documents", authenticate, authorizeRoles(Role.USER, Role.COORDINATOR), documentUploadValidation, submitVerificationDocuments);
// COORDINATOR SELF-MANAGEMENT
router.patch("/coordinator/availability", authenticate, authorizeRoles(Role.COORDINATOR), coordinatorAvailabilityValidation, updateCoordinatorAvailability);
router.put("/coordinator/unavailable-dates", authenticate, authorizeRoles(Role.COORDINATOR), coordinatorUnavailableDatesValidation, coordinatorUnavailableDates);
router.put("/coordinator/serviceable-locations", authenticate, authorizeRoles(Role.COORDINATOR), serviceableLocationsValidation, updateServiceableLocations);
// ADMIN - STATIC ROUTES
router.post("/admin", authenticate, invalidateAuthorizationShadow, auditAdmin("admin.auth.create_admin", "auth"), authorizeRoles(Role.ADMIN), requirePermission("admin.create"), createAdminValidation, createAdmin);
router.patch("/admin/:id", authenticate, auditAdmin("admin.auth.update_admin_profile", "auth", "id"), authorizeRoles(Role.ADMIN), requirePermission("admin.read"), requirePermission("admin.update"), param("id").isMongoId().withMessage("Invalid administrator ID"), body().custom((value) => {
    if (!value ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        Object.keys(value).some((key) => key !== "fullName")) {
        throw new Error("Only fullName can be updated");
    }
    return true;
}), body("fullName")
    .isString()
    .bail()
    .trim()
    .isLength({
    min: 2,
    max: 100,
})
    .withMessage("Full name must contain between 2 and 100 characters"), validate, updateAdminProfile);
router.patch("/admin/:id/status", authenticate, invalidateAuthorizationShadow, auditAdmin("admin.auth.update_admin_status", "auth", "id"), authorizeRoles(Role.ADMIN), requirePermission("admin.read"), requirePermission("admin.status"), param("id").isMongoId().withMessage("Invalid administrator ID"), body().custom((value) => {
    if (!value ||
        typeof value !== "object" ||
        Array.isArray(value) ||
        Object.keys(value).some((key) => key !== "isActive") ||
        typeof value.isActive !== "boolean") {
        throw new Error("Only a boolean isActive field is allowed");
    }
    return true;
}), validate, updateAdminStatus);
router.post("/export-users", authenticate, auditAdmin("admin.auth.export_users_csv", "auth"), authorizeRoles(Role.ADMIN), exportUsersValidation, requireAccountPermission("export", "exportIds"), exportUsersCsv);
router.post("/export-admin-users", authenticate, auditAdmin("admin.auth.export_admin_users_csv", "auth"), authorizeRoles(Role.ADMIN), requirePermission("admin.read"), requirePermission("admin.export"), exportAdminUsersValidation, exportAdminUsersCsv);
router.get("/get-all-user", authenticate, authorizeRoles(Role.ADMIN), optionalSearchValidation("search", 100), validate, requireAccountPermission("read", "list"), getAllUsers);
router.patch("/verify-documents", authenticate, auditAdmin("admin.auth.approve_or_reject_docs", "auth"), authorizeRoles(Role.ADMIN), verificationStatusValidation, requireAccountPermission("verify_documents", "bodyId"), approveOrRejectDocs);
// ADMIN - USER PARAMETERIZED ROUTES
router.patch("/deactivate-user/:id", authenticate, invalidateAuthorizationShadow, auditAdmin("admin.auth.deactivate_user", "auth", "id"), authorizeRoles(Role.ADMIN), param("id").isMongoId().withMessage("Invalid account ID"), body("status").isBoolean().withMessage("Status must be boolean").toBoolean(), validate, requireAccountPermission("status", "id"), deactivateUser);
router.get("/get-user-by-id/:id", authenticate, authorizeRoles(Role.ADMIN), requireAccountPermission("read", "id"), getUserById);
router.get("/get-user-by-email-or-phone/:identifier", authenticate, authorizeRoles(Role.ADMIN), requireAccountPermission("read", "lookup"), getUserByEmailOrPhone);
// ADMIN - COORDINATORS
// Static coordinator collection route first.
router.get("/coordinators", authenticate, authorizeRoles(Role.ADMIN), requirePermission("coordinator.read"), coordinatorListValidation, getCoordinators);
// More specific coordinator actions before the generic /:coordinatorId route.
router.patch("/coordinators/:coordinatorId/approval", authenticate, auditAdmin("admin.auth.update_coordinator_approval", "auth", "coordinatorId"), authorizeRoles(Role.ADMIN), requirePermission("coordinator.approve"), coordinatorApprovalValidation, updateCoordinatorApproval);
router.patch("/coordinators/:coordinatorId/settings", authenticate, auditAdmin("admin.auth.update_coordinator_settings", "auth", "coordinatorId"), authorizeRoles(Role.ADMIN), requirePermission("coordinator.settings"), coordinatorSettingsValidation, updateCoordinatorSettings);
// Generic coordinator detail route last.
router.get("/coordinators/:coordinatorId", authenticate, authorizeRoles(Role.ADMIN), requirePermission("coordinator.read"), coordinatorIdValidation, getCoordinatorById);
// UPLOADS
const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: true,
    legacyHeaders: false,
});
router.post("/upload-single", uploadLimiter, optionalAuthenticate, upload.single("image"), uploadSingle);
router.post("/upload-multiple", uploadLimiter, optionalAuthenticate, upload.array("images", 5), uploadMutliple);
export default router;
//# sourceMappingURL=auth.routes.js.map