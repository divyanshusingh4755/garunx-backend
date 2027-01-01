import { type IUser } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import type { HydratedDocument, Types } from "mongoose";
import mongoose from "mongoose";
import { ApprovalStatus, AvailabilityStatus, VerificationStatus, type Caste, type Gender, type Gotra } from "../types/enums.js";
export declare const ADMIN_USER_EXPORT_COLUMNS: readonly ["fullName", "email", "phoneNumber", "rbacRoles", "isActive", "createdAt"];
export type AdminUserExportColumn = (typeof ADMIN_USER_EXPORT_COLUMNS)[number];
export declare class RefreshAuthError extends Error {
    readonly statusCode: 403 | 409;
    constructor(statusCode: 403 | 409, message: string);
}
declare class AuthService {
    private static getManageableAdmin;
    static updateAdminProfile(actorId: string, adminId: string, fullName: string): Promise<{
        success: boolean;
        message: string;
    }>;
    static updateAdminStatus(actorId: string, adminId: string, isActive: boolean): Promise<{
        success: boolean;
        message: string;
    }>;
    private static invalidateUserCache;
    private static sendAuthNotificationSafely;
    private static generateUserSession;
    static registerUser(role: Role, password?: string, userEmail?: string, phoneNumber?: string): Promise<{
        testOtp?: string;
        user: mongoose.Document<unknown, {}, IUser, {}, mongoose.DefaultSchemaOptions> & IUser & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        } & {
            id: string;
        };
    }>;
    static socialAuth(role: Role, idToken: string, email?: string, userAgent?: string, ip?: string): Promise<{
        user: {
            _id: Types.ObjectId;
            userId: Types.ObjectId;
            email: string | undefined;
            role: Role;
            isComplete: boolean;
            isOtpVerified: boolean;
        };
        registrationToken: string;
        isNewUser: boolean;
    } | {
        isNewUser: boolean;
        user: {
            isEmailVerified: boolean;
            isPhoneVerified: boolean;
            isContactFullyVerified: boolean;
            phoneNumber?: string;
            email?: string;
            googleSubject?: string;
            password?: string;
            role: Role;
            rbacRoles: Types.ObjectId[];
            otpAttempts?: number;
            resetOtpAttempts?: number;
            otp?: string | null;
            otpExpiresAt?: Date | null;
            isOtpVerified: boolean;
            isActive: boolean;
            fullName?: string;
            dob?: Date;
            gender?: Gender;
            profileImage?: string | null;
            isComplete: boolean;
            isResetVerified: boolean;
            referralCode?: string;
            referredBy?: Types.ObjectId | null;
            resetPasswordToken?: string | null;
            resetPasswordExpires?: Date | null;
            savedLocations: string[];
            documentVerification: import("../models/user.model.js").IDocumentVerification;
            bankDocumentVerification: import("../models/user.model.js").IBankDocumentVerification;
            caste?: Caste;
            gotra?: Gotra;
            isDocumentVerified: boolean;
            isBankDocumentVerified: boolean;
            userReference: string;
            ratingSummary?: import("../models/user.model.js").IRatingSummary;
            coordinatorProfile?: import("../models/user.model.js").ICoordinatorProfile;
            verifiedPhoneNumber?: string | null;
            createdAt: Date;
            updatedAt: Date;
            _id: Types.ObjectId;
            $locals: Record<string, unknown>;
            $op: "save" | "validate" | "remove" | null;
            $where: Record<string, unknown>;
            baseModelName?: string;
            collection: mongoose.Collection;
            db: mongoose.Connection;
            errors?: mongoose.Error.ValidationError;
            isNew: boolean;
            schema: mongoose.Schema;
            __v: number;
        };
        accessToken: string;
        refreshToken: string;
        registrationToken?: never;
    }>;
    private static deliverOtp;
    static verifyOtp(userId: string | undefined, otp: string, email: string | undefined, role?: Role): Promise<{
        user: HydratedDocument<IUser>;
        resetToken?: string;
        registrationToken?: string;
    }>;
    static resendOtp(userId: string, email: string, role?: Role): Promise<{
        success: boolean;
        message: string;
    }>;
    static loginUser(identifier: string, role: Role, password?: string, userAgent?: string, ip?: string): Promise<{
        user: IUser;
        accessToken: string;
        refreshToken: string;
    }>;
    static refreshAccesToken(oldRefreshToken: string, userAgent: string, ip?: string): Promise<{
        accessToken: string;
        refreshToken: string;
    }>;
    static logoutUser(refreshToken: string, allDevices?: boolean): Promise<{
        success: boolean;
    }>;
    static forgotPassword(email: string, role: Role): Promise<{
        success: boolean;
        message: string;
    } | {
        message: string;
        testOtp: string;
        success: boolean;
    }>;
    static resetPassword(userId: string, newPassword: string, resetToken: string): Promise<{
        success: boolean;
        message: string;
    }>;
    static changePassword(userId: string, oldPassword: string, newPassword: string): Promise<{
        success: boolean;
        message: string;
    }>;
    static GetAllUsers(page?: number, limit?: number, role?: Role, isComplete?: boolean, isActive?: boolean, search?: string, sortBy?: string, sortOrder?: "asc" | "desc"): Promise<{
        users: (IUser & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            pages: number;
        };
    }>;
    static GetUserById(userId: string): Promise<IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    static GetUserByEmailOrPhone(identifier: string, role: Role): Promise<IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    static deactivateUser(userId: string, status: boolean, authorizedRoles: Role[]): Promise<mongoose.Document<unknown, {}, IUser, {}, mongoose.DefaultSchemaOptions> & IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        id: string;
    }>;
    static completeProfile(userId: string, fullName: string, dob?: Date, gender?: Gender, referralCode?: string, password?: string, profileImage?: string, userAgent?: string, ip?: string, email?: string, phoneNumber?: string, caste?: Caste, gotra?: Gotra, registrationToken?: string, authenticatedUserId?: string): Promise<{
        pendingContact?: {
            type: "EMAIL";
            email: string;
            phoneNumber?: never;
        } | {
            type: "PHONE";
            phoneNumber: string;
            email?: never;
        };
        user: IUser;
        accessToken: string;
        refreshToken: string;
    }>;
    static updateProfile(userId: string, updateData: {
        fullName?: string;
        dob?: Date;
        gender?: string;
        profileImage?: string;
        savedLocations?: string[];
    }): Promise<mongoose.Document<unknown, {}, IUser, {}, mongoose.DefaultSchemaOptions> & IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        id: string;
    }>;
    static uploadVerificationDocuments(userId: string, docs: {
        aadharCard?: string;
        panCard?: string;
        bankPassbook?: string;
        accountNumber?: string;
        accountName?: string;
        bankName?: string;
        ifscCode?: string;
    }): Promise<mongoose.Document<unknown, {}, IUser, {}, mongoose.DefaultSchemaOptions> & IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        id: string;
    }>;
    static updateVerificationStatus(userId: string, type: "document" | "bank", status: VerificationStatus.APPROVED | VerificationStatus.REJECTED, rejectionReason: string | undefined, authorizedRoles: Role[]): Promise<(IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static getCurrentUser(userId: string): Promise<{
        isEmailVerified: boolean;
        isPhoneVerified: boolean;
        isContactFullyVerified: boolean;
        phoneNumber?: string;
        email?: string;
        googleSubject?: string;
        password?: string;
        role: Role;
        rbacRoles: Types.ObjectId[];
        otpAttempts?: number;
        resetOtpAttempts?: number;
        otp?: string | null;
        otpExpiresAt?: Date | null;
        isOtpVerified: boolean;
        isActive: boolean;
        fullName?: string;
        dob?: Date;
        gender?: Gender;
        profileImage?: string | null;
        isComplete: boolean;
        isResetVerified: boolean;
        referralCode?: string;
        referredBy?: Types.ObjectId | null;
        resetPasswordToken?: string | null;
        resetPasswordExpires?: Date | null;
        savedLocations: string[];
        documentVerification: import("../models/user.model.js").IDocumentVerification;
        bankDocumentVerification: import("../models/user.model.js").IBankDocumentVerification;
        caste?: Caste;
        gotra?: Gotra;
        isDocumentVerified: boolean;
        isBankDocumentVerified: boolean;
        userReference: string;
        ratingSummary?: import("../models/user.model.js").IRatingSummary;
        coordinatorProfile?: import("../models/user.model.js").ICoordinatorProfile;
        verifiedPhoneNumber?: string | null;
        createdAt: Date;
        updatedAt: Date;
        _id: Types.ObjectId;
        $locals: Record<string, unknown>;
        $op: "save" | "validate" | "remove" | null;
        $where: Record<string, unknown>;
        baseModelName?: string;
        collection: mongoose.Collection;
        db: mongoose.Connection;
        errors?: mongoose.Error.ValidationError;
        isNew: boolean;
        schema: mongoose.Schema;
        __v: number;
    }>;
    static updateCoordinatorApproval(coordinatorId: string, status: ApprovalStatus, rejectionReason?: string): Promise<(IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static updateCoordinatorAvailability(coordinatorId: string, availabilityStatus: AvailabilityStatus): Promise<{
        availabilityStatus: AvailabilityStatus;
        lastAvailabilityChangedAt: Date;
    }>;
    static updateCoordinatorSettings(coordinatorId: string, settings: {
        maxDailyBookings?: number;
        autoAssignmentEnabled?: boolean;
    }): Promise<{
        maxDailyBookings: number;
        autoAssignmentEnabled: boolean;
    }>;
    static updateCoordinatorServiceableLocations(coordinatorId: string, serviceableLocations: {
        locationId: string | Types.ObjectId;
        caste?: Caste[];
        gotra?: Gotra[];
    }[]): Promise<(IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }) | null>;
    static getCoordinatorById(coordinatorId: string): Promise<IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    static getCoordinators(filters: {
        page?: number;
        limit?: number;
        approvalStatus?: ApprovalStatus;
        availabilityStatus?: AvailabilityStatus;
        locationId?: string;
        caste?: Caste;
        gotra?: Gotra;
        autoAssignmentEnabled?: boolean;
        minimumRating?: number;
        search?: string;
        sortBy?: string;
        sortOrder?: "asc" | "desc";
    }): Promise<{
        coordinators: (IUser & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        })[];
        pagination: {
            total: number;
            page: number;
            limit: number;
            pages: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    static createAdmin(params: {
        fullName: string;
        email: string;
        password: string;
        phoneNumber?: string;
    }): Promise<IUser & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    static exportUsersToCsv(userIds: string[], authorizedRoles: Role[]): Promise<{
        csv: string;
        total: number;
    }>;
    static exportAdminUsersToCsv(userIds: string[], columns?: AdminUserExportColumn[]): Promise<{
        csv: string;
        total: number;
    }>;
    static updateCoordinatorUnavailableDates(coordinatorId: string, unavailableDates: string[]): Promise<{
        unavailableDates: Date[];
    }>;
}
export default AuthService;
//# sourceMappingURL=auth.service.d.ts.map