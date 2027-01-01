import { SocialAuthError } from "../utils/googleAuth.js";
import AuthService, { RefreshAuthError, } from "../services/auth.service.js";
import { Role } from "../types/rbac.js";
import { getClientIp } from "../utils/clientIp.js";
import { ApprovalStatus, AvailabilityStatus } from "../types/enums.js";
import { HttpError } from "../utils/httpError.js";
import { RbacRole } from "../models/role.model.js";
export const register = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { role, password, userEmail, phoneNumber } = req.body;
        const { user, testOtp } = await AuthService.registerUser(role, password, userEmail, phoneNumber);
        const nextStep = "VERIFY_OTP";
        res.status(201).json({
            success: true,
            message: "Registration initiated. Please verify your OTP.",
            ...(testOtp ? { otp: testOtp, otpTestMode: true } : {}),
            user: {
                userId: user._id,
                role: user.role,
                phoneNumber: user.phoneNumber,
                email: user.email,
                isOtpVerified: user.isOtpVerified,
                otpChannel: userEmail ? "EMAIL" : "SMS",
                nextStep,
            },
        });
    }
    catch (error) {
        res.status([429, 503].includes(error.statusCode) ? error.statusCode : 400).json({
            success: false,
            message: error.message || "Registration failed",
        });
    }
};
export const socialAuth = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { role, idToken, email } = req.body;
        const { userAgent, ip } = getClientIp(req);
        const result = await AuthService.socialAuth(role, idToken, email, userAgent, ip);
        const nextStep = result.isNewUser ? "COMPLETE_PROFILE" : "DASHBOARD";
        res.status(200).json({
            success: true,
            message: result.isNewUser
                ? "Social account linked. Please complete your profile."
                : "Login successful",
            ...result,
            nextStep,
        });
    }
    catch (error) {
        const known = error instanceof SocialAuthError;
        if (!known)
            console.error("[SOCIAL AUTH] Unexpected failure", error?.name, error?.code);
        res.status(known ? error.statusCode : 500).json({
            success: false,
            message: known ? error.message : "Social authentication failed. Please try again.",
        });
    }
};
export const verifyOtp = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { userId, otp, email, role } = req.body;
        const result = await AuthService.verifyOtp(userId, otp, email, role);
        const { user } = result;
        if (!user) {
            return res.status(400).json({
                success: false,
                message: "Invalid OTP or Session expired",
            });
        }
        const isRegistrationFlow = !!userId;
        res.status(200).json({
            success: true,
            message: isRegistrationFlow
                ? "OTP verified. Please complete your profile."
                : "OTP verified. You may now reset your password.",
            data: {
                userId: user._id,
                role: user.role,
                isOtpVerified: user.isOtpVerified,
                isResetVerified: user.isResetVerified,
                isComplete: user.isComplete,
                ...("resetToken" in result && { resetToken: result.resetToken }),
                ...("registrationToken" in result && { registrationToken: result.registrationToken }),
            },
        });
    }
    catch (error) {
        res.status(error.statusCode === 503 ? 503 : 400).json({
            success: false,
            message: error.message || "OTP verification failed",
        });
    }
};
export const resendOtp = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { userId, email, role } = req.body;
        if (!userId && !email) {
            return res.status(400).json({
                success: false,
                message: "Either User ID or email is required.",
            });
        }
        const result = await AuthService.resendOtp(userId, email, role);
        res.status(200).json({
            success: true,
            message: result.message || "A new OTP has been sent successfully",
            ...("testOtp" in result && result.testOtp ? { otp: result.testOtp, otpTestMode: true } : {}),
        });
    }
    catch (error) {
        res.status([429, 503].includes(error.statusCode) ? error.statusCode : 400).json({
            success: false,
            message: error.message || "Failed to resend OTP",
        });
    }
};
export const login = async (req, res) => {
    try {
        const { identifier, password, role } = req.body;
        if (!role) {
            return res.status(400).json({
                success: false,
                message: "Please specify the role for login.",
            });
        }
        const { userAgent, ip } = getClientIp(req);
        const { user, accessToken, refreshToken } = await AuthService.loginUser(identifier, role, password, userAgent, ip);
        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        });
        res.status(200).json({
            success: true,
            message: "Login successful",
            user,
            accessToken,
            refreshToken,
        });
    }
    catch (error) {
        if (error.message.includes("incomplete")) {
            return res.status(403).json({
                success: false,
                message: error.message,
                nextStep: "COMPLETE_PROFILE",
            });
        }
        if (error.message.includes("verify")) {
            return res.status(403).json({
                success: false,
                message: error.message,
                nextStep: "VERIFY_OTP",
            });
        }
        const statusCode = error.message.includes("not found") ? 404 : 401;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Login failed",
        });
    }
};
export const refreshToken = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const oldToken = req.body?.refreshToken || req.cookies?.refreshToken;
    if (typeof oldToken !== "string" || !oldToken) {
        return res.status(401).json({
            success: false,
            message: "Session expired. Please login again.",
        });
    }
    try {
        const { userAgent, ip } = getClientIp(req);
        const { accessToken, refreshToken: newRefreshToken } = await AuthService.refreshAccesToken(oldToken, userAgent, ip);
        res.cookie("refreshToken", newRefreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        });
        res.json({ success: true, accessToken, refreshToken: newRefreshToken });
    }
    catch (error) {
        if (error instanceof RefreshAuthError) {
            return res.status(error.statusCode).json({ success: false, message: error.message });
        }
        // Do not clear credentials or expose database/provider errors on outages.
        return res
            .status(503)
            .json({ success: false, message: "Authentication temporarily unavailable. Please retry." });
    }
};
export const logout = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const refreshToken = req.body?.refreshToken || req.cookies?.refreshToken;
        const allDevices = req.body?.allDevices === true;
        if (refreshToken) {
            await AuthService.logoutUser(refreshToken, allDevices);
        }
        res.clearCookie("refreshToken", {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
        });
        res.status(200).json({
            success: true,
            message: allDevices ? "Logged out from all devices for this role" : "Logged out successfully",
        });
    }
    catch (error) {
        res.status(503).json({
            success: false,
            message: "Session revocation could not be completed. Please retry.",
        });
    }
};
export const forgotPassword = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { email, role } = req.body;
        if (!email || !role) {
            return res.status(400).json({
                success: false,
                message: "Email and Role are required to reset password",
            });
        }
        const result = await AuthService.forgotPassword(email, role);
        res.status(200).json({
            success: true,
            message: result.message || "Reset code sent to your email",
            nextStep: "RESET_PASSWORD",
            ...("testOtp" in result && result.testOtp ? { otp: result.testOtp, otpTestMode: true } : {}),
        });
    }
    catch (error) {
        const statusCode = error.statusCode === 503 ? 503 : 500;
        res.status(statusCode).json({
            success: false,
            message: "Email delivery is temporarily unavailable. Please try again.",
        });
    }
};
export const resetPassword = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { userId, newPassword, resetToken } = req.body;
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "UserId is missing",
            });
        }
        if (!newPassword || newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters long.",
            });
        }
        await AuthService.resetPassword(userId, newPassword, resetToken);
        res.clearCookie("refreshToken", {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
        });
        res.status(200).json({
            success: true,
            message: "Password reset successfully. Please login with your new credentials.",
        });
    }
    catch (error) {
        const statusCode = error.message.includes("expired") || error.message.includes("invalid") ? 400 : 500;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to reset password.",
        });
    }
};
export const changePassword = async (req, res) => {
    try {
        const { oldPassword, newPassword } = req.body;
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({ success: false, message: "Unauthorized" });
        }
        if (!oldPassword) {
            return res.status(400).json({
                success: false,
                message: "Existing Password missing",
            });
        }
        if (!newPassword || newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters long.",
            });
        }
        await AuthService.changePassword(userId, oldPassword, newPassword);
        res.clearCookie("refreshToken", {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
        });
        res.status(200).json({
            success: true,
            message: "Password reset successfully. Please login with your new credentials.",
        });
    }
    catch (error) {
        const statusCode = error.message.includes("expired") || error.message.includes("invalid") ? 400 : 500;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to reset password.",
        });
    }
};
export const getAllUsers = async (req, res) => {
    try {
        const { limit, page, role, isComplete, isActive, search, sortBy, sortOrder } = req.query;
        if (role !== undefined && role !== Role.USER && role !== Role.COORDINATOR) {
            return res.status(400).json({
                success: false,
                message: "Only customer and coordinator accounts can be retrieved through this endpoint",
            });
        }
        const { users, pagination } = await AuthService.GetAllUsers(Number(page) || 1, Number(limit) || 40, role, isComplete === "true" ? true : isComplete === "false" ? false : undefined, isActive === "true" ? true : isActive === "false" ? false : undefined, search, sortBy || "fullName", sortOrder || "asc");
        res.status(200).json({
            success: true,
            data: users,
            pagination,
        });
    }
    catch (error) {
        res.status(500).json({
            success: false,
            message: error.message || "Error fetching users. Please try again later.",
        });
    }
};
export const getAllAdminUsers = async (req, res) => {
    try {
        const { limit, page, isComplete, isActive, search, sortBy, sortOrder } = req.query;
        const { users, pagination } = await AuthService.GetAllUsers(Number(page) || 1, Number(limit) || 40, Role.ADMIN, isComplete === "true" ? true : isComplete === "false" ? false : undefined, isActive === "true" ? true : isActive === "false" ? false : undefined, search, sortBy || "fullName", sortOrder === "desc" ? "desc" : "asc");
        const protectedRoles = await RbacRole.find({
            $or: [{ isSystem: true }, { key: "SUPER_ADMIN" }],
        })
            .select("_id")
            .lean();
        const protectedRoleIds = new Set(protectedRoles.map((role) => role._id.toString()));
        res.setHeader("Cache-Control", "private, no-store");
        res.status(200).json({
            success: true,
            data: users.map((user) => ({
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
                phoneNumber: user.phoneNumber,
                role: user.role,
                rbacRoles: user.rbacRoles,
                isActive: user.isActive,
                userReference: user.userReference,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt,
                isProtectedAdmin: (user.rbacRoles || []).some((roleId) => protectedRoleIds.has(roleId.toString())),
            })),
            pagination,
        });
    }
    catch (error) {
        console.error("Failed to fetch administrators:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch administrators",
        });
    }
};
export const updateAdminProfile = async (req, res) => {
    try {
        const result = await AuthService.updateAdminProfile(req.user.userId, req.params.id, req.body.fullName);
        res.status(200).json(result);
    }
    catch (error) {
        if (error instanceof HttpError) {
            res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
            return;
        }
        console.error("Administrator profile update failed:", error);
        res.status(500).json({
            success: false,
            message: "Failed to update administrator profile",
        });
    }
};
export const updateAdminStatus = async (req, res) => {
    try {
        const result = await AuthService.updateAdminStatus(req.user.userId, req.params.id, req.body.isActive);
        res.status(200).json(result);
    }
    catch (error) {
        if (error instanceof HttpError) {
            res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
            return;
        }
        console.error("Administrator status update failed:", error);
        res.status(500).json({
            success: false,
            message: "Failed to update administrator status",
        });
    }
};
export const getUserById = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({
                success: false,
                message: "User ID is required.",
            });
        }
        const data = await AuthService.GetUserById(id);
        const authorizedRoles = res.locals.authorizedAccountRoles;
        if (!authorizedRoles?.includes(data.role)) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }
        res.status(200).json({
            success: true,
            data,
        });
    }
    catch (error) {
        const isNotFound = error.message.toLowerCase().includes("not found");
        const isInvalidId = error.name === "CastError" || error.message.includes("format");
        const status = isNotFound ? 404 : isInvalidId ? 400 : 500;
        res.status(status).json({
            success: false,
            message: error.message || "Error retrieving user data.",
        });
    }
};
export const getUserByEmailOrPhone = async (req, res) => {
    try {
        const { identifier } = req.params;
        const { role } = req.query;
        if (role !== Role.USER && role !== Role.COORDINATOR) {
            return res.status(400).json({
                success: false,
                message: "A valid customer or coordinator role is required",
            });
        }
        const data = await AuthService.GetUserByEmailOrPhone(identifier, role);
        res.status(200).json({
            success: true,
            data,
        });
    }
    catch (error) {
        const isNotFound = error.message.includes("found");
        const status = isNotFound ? 404 : 500;
        res.status(status).json({
            success: false,
            message: error.message || "Error retrieving user data. Please try again later.",
        });
    }
};
export const deactivateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (!id || status === undefined) {
            return res.status(400).json({
                success: false,
                message: "User ID and Status is required.",
            });
        }
        await AuthService.deactivateUser(id, status, res.locals.authorizedAccountRoles);
        res.status(200).json({
            success: true,
            message: status
                ? "Account activated successfully"
                : "Account deactivated successfully and all sessions revoked",
        });
    }
    catch (error) {
        const isNotFound = error.message.toLowerCase().includes("not found");
        const isInvalidId = error.name === "CastError";
        const status = isNotFound ? 404 : isInvalidId ? 400 : 500;
        res.status(status).json({
            success: false,
            message: error.message || "Error deactivating user. Please try again later.",
        });
    }
};
export const completeProfile = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
        const { userId, fullName, dob, gender, referralCode, password, profileImage, email, phoneNumber, caste, gotra, } = req.body;
        if (!userId || !fullName) {
            return res.status(400).json({
                success: false,
                message: "User ID and Full Name are required.",
            });
        }
        const { userAgent, ip } = getClientIp(req);
        const { user, accessToken, refreshToken, pendingContact } = await AuthService.completeProfile(userId, fullName, dob, gender, referralCode, password, profileImage, userAgent, ip, email, phoneNumber, caste, gotra, req.body.registrationToken, req.user?.userId);
        res.cookie("refreshToken", refreshToken, {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        });
        res.status(200).json({
            success: true,
            message: "Profile completed successfully. You are now fully registered.",
            user,
            accessToken,
            refreshToken,
            ...(pendingContact ? { pendingContact } : {}),
        });
    }
    catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || "Profile completion failed",
        });
    }
};
export const updateProfile = async (req, res) => {
    try {
        const userId = req.user?.userId;
        const { fullName, dob, gender, profileImage, savedLocations } = req.body;
        const dataToUpdate = {};
        if (fullName !== undefined) {
            dataToUpdate.fullName = fullName;
        }
        if (dob !== undefined) {
            dataToUpdate.dob = dob;
        }
        if (gender !== undefined) {
            dataToUpdate.gender = gender;
        }
        if (profileImage !== undefined) {
            dataToUpdate.profileImage = profileImage;
        }
        if (savedLocations !== undefined) {
            dataToUpdate.savedLocations = savedLocations;
        }
        if (Object.keys(dataToUpdate).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid profile fields provided",
            });
        }
        const user = await AuthService.updateProfile(userId, dataToUpdate);
        res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            data: user,
        });
    }
    catch (error) {
        res.status(400).json({
            success: false,
            message: error.message,
        });
    }
};
export const uploadSingle = async (req, res) => {
    try {
        res.json({ success: true, url: req.file.location });
    }
    catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || "Failed to upload single image",
        });
    }
};
export const uploadMutliple = async (req, res) => {
    try {
        const urls = req.files.map((file) => file.location);
        res.json({ success: true, urls });
    }
    catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || "Failed to upload multiple image",
        });
    }
};
export const submitVerificationDocuments = async (req, res) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized access",
            });
        }
        const { aadharCard, panCard, bankPassbook, accountNumber, accountName, bankName, ifscCode } = req.body;
        const updatedUser = await AuthService.uploadVerificationDocuments(userId, {
            aadharCard,
            panCard,
            bankPassbook,
            accountNumber,
            accountName,
            bankName,
            ifscCode,
        });
        const submitted = [];
        if (aadharCard || panCard) {
            submitted.push("Identity documents submitted for verification");
        }
        if (bankPassbook) {
            submitted.push("Bank details submitted for verification");
        }
        return res.status(200).json({
            success: true,
            message: submitted.join(". "),
            data: {
                identity: {
                    status: updatedUser.documentVerification.status,
                    isVerified: updatedUser.isDocumentVerified,
                },
                bank: {
                    status: updatedUser.bankDocumentVerification.status,
                    isVerified: updatedUser.isBankDocumentVerified,
                },
                coordinatorApproval: updatedUser.coordinatorProfile?.approvalStatus,
            },
        });
    }
    catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message || "Failed to submit verification documents",
        });
    }
};
export const approveOrRejectDocs = async (req, res) => {
    try {
        const { userId, type, status, rejectionReason } = req.body;
        const updatedUser = await AuthService.updateVerificationStatus(userId, type, status, rejectionReason, res.locals.authorizedAccountRoles);
        const verificationName = type === "document" ? "Identity documents" : "Bank details";
        return res.status(200).json({
            success: true,
            message: `${verificationName} ${status.toLowerCase()} successfully`,
            data: {
                userId: updatedUser?._id,
                documentStatus: updatedUser?.documentVerification.status,
                bankStatus: updatedUser?.bankDocumentVerification.status,
                isDocumentVerified: updatedUser?.isDocumentVerified,
                isBankDocumentVerified: updatedUser?.isBankDocumentVerified,
                coordinatorApprovalStatus: updatedUser?.coordinatorProfile?.approvalStatus,
            },
        });
    }
    catch (error) {
        const statusCode = error.message?.toLowerCase().includes("not found") ? 404 : 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to update verification status",
        });
    }
};
export const getCurrentUser = async (req, res) => {
    try {
        const userId = req.user?.userId;
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const user = await AuthService.getCurrentUser(userId);
        res.status(200).json({
            success: true,
            data: user,
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found") ? 404 : 500;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to fetch current user",
        });
    }
};
export const updateCoordinatorApproval = async (req, res) => {
    try {
        const { coordinatorId } = req.params;
        const { status, rejectionReason } = req.body;
        const coordinator = await AuthService.updateCoordinatorApproval(coordinatorId, status, rejectionReason);
        res.status(200).json({
            success: true,
            message: status === ApprovalStatus.APPROVED
                ? "Coordinator approved successfully"
                : "Coordinator approval updated successfully",
            data: coordinator,
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found")
            ? 404
            : error.message.includes("verified")
                ? 409
                : 400;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to update coordinator approval",
        });
    }
};
export const updateCoordinatorAvailability = async (req, res) => {
    try {
        const coordinatorId = req.user?.userId;
        const { availabilityStatus } = req.body;
        if (!coordinatorId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const data = await AuthService.updateCoordinatorAvailability(coordinatorId, availabilityStatus);
        res.status(200).json({
            success: true,
            message: "Availability updated successfully",
            data,
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found")
            ? 404
            : error.message.includes("approved")
                ? 403
                : 400;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to update availability",
        });
    }
};
export const updateCoordinatorSettings = async (req, res) => {
    try {
        const adminId = req.user?.userId;
        const { maxDailyBookings, autoAssignmentEnabled } = req.body;
        const { coordinatorId } = req.params;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        if (!coordinatorId) {
            return res.status(400).json({
                success: false,
                message: "Coordinator ID is required.",
            });
        }
        const data = await AuthService.updateCoordinatorSettings(coordinatorId, {
            maxDailyBookings,
            autoAssignmentEnabled,
        });
        res.status(200).json({
            success: true,
            message: "Coordinator settings updated successfully",
            data,
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found")
            ? 404
            : error.message.includes("approved")
                ? 403
                : 400;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to update coordinator settings",
        });
    }
};
export const updateServiceableLocations = async (req, res) => {
    try {
        const coordinatorId = req.user?.userId;
        const { serviceableLocations } = req.body;
        if (!coordinatorId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const coordinator = await AuthService.updateCoordinatorServiceableLocations(coordinatorId, serviceableLocations);
        res.status(200).json({
            success: true,
            message: "Serviceable locations updated successfully",
            data: coordinator,
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found") ? 404 : 400;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to update serviceable locations",
        });
    }
};
export const getCoordinatorById = async (req, res) => {
    try {
        const { coordinatorId } = req.params;
        const coordinator = await AuthService.getCoordinatorById(coordinatorId);
        res.status(200).json({
            success: true,
            data: coordinator,
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found") ? 404 : 400;
        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to fetch coordinator",
        });
    }
};
export const getCoordinators = async (req, res) => {
    try {
        const { page, limit, approvalStatus, availabilityStatus, locationId, caste, gotra, autoAssignmentEnabled, minimumRating, search, sortBy, sortOrder, } = req.query;
        const filters = {
            page: Number(page) || 1,
            limit: Number(limit) || 20,
        };
        if (approvalStatus !== undefined) {
            filters.approvalStatus = approvalStatus;
        }
        if (availabilityStatus !== undefined) {
            filters.availabilityStatus = availabilityStatus;
        }
        if (locationId !== undefined) {
            filters.locationId = locationId;
        }
        if (caste !== undefined) {
            filters.caste = caste;
        }
        if (gotra !== undefined) {
            filters.gotra = gotra;
        }
        if (autoAssignmentEnabled !== undefined) {
            filters.autoAssignmentEnabled = autoAssignmentEnabled === "true";
        }
        if (minimumRating !== undefined) {
            filters.minimumRating = Number(minimumRating);
        }
        if (search !== undefined) {
            filters.search = search;
        }
        if (sortBy !== undefined) {
            filters.sortBy = sortBy;
        }
        if (sortOrder !== undefined) {
            filters.sortOrder = sortOrder;
        }
        const result = await AuthService.getCoordinators(filters);
        res.status(200).json({
            success: true,
            data: result.coordinators,
            pagination: result.pagination,
        });
    }
    catch (error) {
        res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch coordinators",
        });
    }
};
export const createAdmin = async (req, res) => {
    try {
        const { fullName, email, password, phoneNumber } = req.body;
        const admin = await AuthService.createAdmin({ fullName, email, password, phoneNumber });
        return res.status(201).json({
            success: true,
            message: "Admin account created successfully",
            data: admin,
        });
    }
    catch (error) {
        if (error.message === "Admin account with this email or phone number already exists") {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        return res.status(400).json({
            success: false,
            message: error.message || "Failed to create admin account",
        });
    }
};
export const exportUsersCsv = async (req, res) => {
    try {
        const { userIds } = req.body;
        const result = await AuthService.exportUsersToCsv(userIds, res.locals.authorizedAccountRoles);
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="users-${timestamp}.csv"`);
        return res.status(200).send(result.csv);
    }
    catch (error) {
        if (error.message === "No users found for export") {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }
        return res.status(400).json({
            success: false,
            message: error.message || "Failed to export users",
        });
    }
};
export const exportAdminUsersCsv = async (req, res) => {
    try {
        const { userIds, columns } = req.body;
        const result = await AuthService.exportAdminUsersToCsv(userIds, columns);
        const date = new Date().toISOString().slice(0, 10);
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="admin-users-${date}.csv"`);
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        return res.status(200).send("\uFEFF" + result.csv);
    }
    catch (error) {
        if (error instanceof HttpError) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message,
            });
        }
        console.error("Admin user export failed:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to export administrators",
        });
    }
};
export const coordinatorUnavailableDates = async (req, res) => {
    try {
        const coordinatorId = req.user?.userId;
        const { unavailableDates } = req.body;
        if (!coordinatorId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized",
            });
        }
        const data = await AuthService.updateCoordinatorUnavailableDates(coordinatorId, unavailableDates);
        return res.status(200).json({
            success: true,
            message: "Unavailable dates updated successfully",
        });
    }
    catch (error) {
        const statusCode = error.message.includes("not found")
            ? 404
            : error.message.includes("approved")
                ? 403
                : 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to update coordinator unavailable dates",
        });
    }
};
//# sourceMappingURL=auth.controllers.js.map