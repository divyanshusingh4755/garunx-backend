import {
  canUseLoginIdentifier,
  contactVerificationStatus,
  passwordRecoveryEmailFilter,
} from "../utils/verifiedContacts.js";
import { isOtpTestMode, canExposeResetOtp } from "../utils/otpTestMode.js";
import { AuditLogService } from "./audit-log.service.js";
import { Booking } from "../models/booking.model.js";
import { bookingRangeForLeaveLabel } from "../utils/coordinatorBookingDate.js";
import { verifyGoogleIdentity, SocialAuthError } from "../utils/googleAuth.js";
import {
  normalizeIndianPhone,
  phoneAliases,
  sendRegistrationSms,
  SmsDeliveryError,
} from "../utils/sendSms.js";
import { AccountEmailService } from "./account-email.service.js";
import bcrypt from "bcrypt";
import { User, type IUser } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import type { ClientSession, HydratedDocument, QueryFilter, Types } from "mongoose";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { Session } from "../models/session.model.js";
import { Counter } from "../models/counter.model.js";
import crypto from "crypto";
import { EmailService, EmailDeliveryError } from "../utils/sendEmail.js";
import {
  generateOtp,
  otpDigest,
  generateGrant,
  grantDigest,
  OTP_TTL_MS,
  OTP_COOLDOWN_MS,
  OTP_MAX_ATTEMPTS,
  GRANT_TTL_MS,
} from "../utils/emailOtp.js";
import { generateUniqueCode } from "../utils/generateUniqueCode.js";
import {
  ApprovalStatus,
  AvailabilityStatus,
  VerificationStatus,
  type Caste,
  type Gender,
  type Gotra,
} from "../types/enums.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { BookingService } from "./booking.service.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { CACHE_TTL_SECONDS } from "../cache/constants.js";
import { RbacRole } from "../models/role.model.js";
import { escapeCsv } from "../utils/csv.js";
import { HttpError } from "../utils/httpError.js";

// Prefix distinguishes hashed credentials from legacy JWTs during migration.
const refreshDigest = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");
const storedRefreshToken = (token: string): string => `sha256:${refreshDigest(token)}`;
const matchesRefreshToken = (stored: string, token: string): boolean =>
  stored === storedRefreshToken(token) || stored === token;

export const ADMIN_USER_EXPORT_COLUMNS = [
  "fullName",
  "email",
  "phoneNumber",
  "rbacRoles",
  "isActive",
  "createdAt",
] as const;

export type AdminUserExportColumn = (typeof ADMIN_USER_EXPORT_COLUMNS)[number];

export class RefreshAuthError extends Error {
  constructor(
    public readonly statusCode: 403 | 409,
    message: string,
  ) {
    super(message);
  }
}

class AuthService {
  private static async getManageableAdmin(
    actorId: string,
    adminId: string,
    session?: ClientSession,
  ) {
    if (!mongoose.isValidObjectId(actorId) || !mongoose.isValidObjectId(adminId)) {
      throw new HttpError(400, "Invalid administrator ID");
    }

    const query = User.findOne({
      _id: adminId,
      role: Role.ADMIN,
    }).select("_id fullName isActive rbacRoles");

    if (session) {
      query.session(session);
    }

    const admin = await query.lean();

    if (!admin) {
      throw new HttpError(404, "Administrator not found");
    }

    const protectedRoleQuery = RbacRole.exists({
      _id: {
        $in: admin.rbacRoles || [],
      },
      $or: [{ isSystem: true }, { key: "SUPER_ADMIN" }],
    });

    if (session) {
      protectedRoleQuery.session(session);
    }

    const protectedRole = await protectedRoleQuery;

    if (protectedRole) {
      throw new HttpError(403, "Protected system administrator cannot be modified");
    }

    return admin;
  }

  static async updateAdminProfile(actorId: string, adminId: string, fullName: string) {
    if (
      typeof fullName !== "string" ||
      fullName.trim().length < 2 ||
      fullName.trim().length > 100
    ) {
      throw new HttpError(400, "Full name must contain between 2 and 100 characters");
    }

    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const admin = await this.getManageableAdmin(actorId, adminId, session);

        const result = await User.updateOne(
          {
            _id: admin._id,
            role: Role.ADMIN,
          },
          {
            $set: {
              fullName: fullName.trim(),
            },
          },
          {
            session,
            runValidators: true,
          },
        );

        if (result.matchedCount !== 1) {
          throw new HttpError(404, "Administrator not found");
        }
      });
    } finally {
      await session.endSession();
    }

    await this.invalidateUserCache(adminId);

    return {
      success: true,
      message: "Administrator profile updated successfully",
    };
  }

  static async updateAdminStatus(actorId: string, adminId: string, isActive: boolean) {
    if (typeof isActive !== "boolean") {
      throw new HttpError(400, "Account status must be boolean");
    }

    if (actorId.toLowerCase() === adminId.toLowerCase()) {
      throw new HttpError(403, "You cannot change your own administrator account status");
    }

    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        const admin = await this.getManageableAdmin(actorId, adminId, session);

        const result = await User.updateOne(
          {
            _id: admin._id,
            role: Role.ADMIN,
          },
          {
            $set: {
              isActive,
            },
          },
          {
            session,
            runValidators: true,
          },
        );

        if (result.matchedCount !== 1) {
          throw new HttpError(404, "Administrator not found");
        }

        if (!isActive) {
          await Session.deleteMany(
            {
              userId: admin._id,
            },
            {
              session,
            },
          );
        }
      });
    } finally {
      await session.endSession();
    }

    await Promise.all([
      this.invalidateUserCache(adminId),

      RedisCacheService.delete(CacheKeys.rbacUserAccess(adminId)),
    ]);

    return {
      success: true,
      message: isActive
        ? "Administrator activated successfully"
        : "Administrator deactivated successfully and all sessions revoked",
    };
  }

  private static async invalidateUserCache(userId: string): Promise<void> {
    await Promise.all([
      RedisCacheService.delete(CacheKeys.userDetail(userId)),
      RedisCacheService.delete(CacheKeys.currentUser(userId)),
      RedisCacheService.delete(CacheKeys.coordinatorDetail(userId)),
      RedisCacheService.deleteByPattern(CacheKeys.userListPattern()),
      RedisCacheService.deleteByPattern(CacheKeys.coordinatorListPattern()),
    ]);
  }

  // Auth/security notifications must never break the primary auth action. Example: - password was already changed successfully - admin already approved/rejected verification If Redis / BullMQ / Firebase / template configuration has a problem, we log it and keep the successful business action successful.
  private static async sendAuthNotificationSafely(params: {
    recipientId: string;
    recipientRole: Role;
    templateCode: string;
    variables?: Record<string, string | number | boolean | Date | null | undefined>;
    dedupeKey: string;
    email?: boolean;
    push?: boolean;
  }): Promise<void> {
    try {
      await AccountEmailService.queueAccountNotice({
        ...params,
        email: params.email ?? false,
        push: params.push ?? true,
      });
    } catch (error) {
      console.error(
        "[AUTH NOTIFICATION] Could not persist account notification",
        params.templateCode,
      );
    }
  }

  private static async generateUserSession(
    user: HydratedDocument<IUser>,
    userAgent?: string,
    ip?: string,
    mongoSession?: ClientSession,
  ) {
    const familyId = crypto.randomUUID();

    const accessToken = jwt.sign(
      { userId: user._id, role: user.role, familyId },
      process.env.JWT_ACCESS_SECRET as string,
      { expiresIn: "15m" },
    );

    const refreshToken = jwt.sign(
      { userId: user._id, familyId, jti: crypto.randomUUID() },
      process.env.JWT_REFRESH_SECRET as string,
      { expiresIn: "30d" },
    );

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // A user agent is descriptive metadata, not a unique device identity.
    await Session.create(
      [
        {
          userId: user._id,
          refreshToken: storedRefreshToken(refreshToken),
          familyId,
          expiresAt,
          deviceInfo: userAgent || "unknown",
          ...(ip && { ipAddress: ip }),
        },
      ],
      mongoSession ? { session: mongoSession } : {},
    );

    const userObject = user.toObject();
    delete userObject.password;
    delete userObject.otp;
    delete userObject.otpExpiresAt;
    delete userObject.resetPasswordToken;
    delete userObject.resetPasswordExpires;
    delete userObject.otpAttempts;
    delete userObject.resetOtpAttempts;

    return {
      user: { ...userObject, ...contactVerificationStatus(userObject) },
      accessToken,
      refreshToken,
    };
  }

  static async registerUser(
    role: Role,
    password?: string,
    userEmail?: string,
    phoneNumber?: string,
  ) {
    if (Boolean(userEmail) === Boolean(phoneNumber))
      throw new Error("Provide exactly one email or phone number for registration");
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      if (role === Role.ADMIN) {
        throw new Error("Admin registration is not allowed through public registration");
      }

      const finalEmail = userEmail?.trim().toLowerCase();
      const finalNumber = phoneNumber ? normalizeIndianPhone(phoneNumber) : undefined;
      const identity = finalEmail ?? `sms:${finalNumber}`;
      const query = finalEmail ? { email: finalEmail, role } : { phoneNumber: finalNumber!, role };
      const matches = await User.find(
        finalEmail ? query : { role, phoneNumber: { $in: phoneAliases(finalNumber!) } },
      )
        .select("+otpExpiresAt")
        .limit(2)
        .session(session);
      if (matches.length > 1) throw new Error("Duplicate accounts require support assistance");
      const existingUser = matches[0];
      // Legacy accounts with email use email verification; never switch their channel via phone registration.
      if (existingUser && !finalEmail && existingUser.email && !existingUser.isComplete)
        throw new Error("Account already has an email. Use email registration or contact support.");
      if (existingUser && !existingUser.isActive) throw new Error("Account is deactivated");
      if (existingUser?.isComplete)
        throw new Error("Account is already registered. Please login instead.");
      if (existingUser?.isOtpVerified)
        throw new Error(
          "Registration already verified. Please complete your profile or request a new OTP.",
        );
      if (
        existingUser?.otpExpiresAt &&
        existingUser.otpExpiresAt.getTime() > Date.now() + OTP_TTL_MS - OTP_COOLDOWN_MS
      ) {
        throw Object.assign(new Error("Please wait before requesting another code"), {
          statusCode: 429,
        });
      }

      // Hash Password
      let hashedPassword;
      if (password) {
        const salt = await bcrypt.genSalt(10);
        hashedPassword = await bcrypt.hash(password, salt);
      }

      // Generate OTP only if NOT a social login
      const generatedOtp = generateOtp();
      const digest = otpDigest("register", identity, role, generatedOtp);
      const otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);

      const filter = existingUser ? { _id: existingUser._id } : query;

      let userReference = existingUser?.userReference;
      if (!userReference) {
        const counter = await Counter.findOneAndUpdate(
          { id: "userId" },
          { $inc: { seq: 1 } },
          { new: true, upsert: true, session },
        );

        userReference = `GX-${counter.seq.toString().padStart(4, "0")}`;
      }

      // Upsert User (Update unverified or create new)
      const user = (await User.findOneAndUpdate(
        filter,
        {
          role,
          userReference,
          otp: digest,
          otpAttempts: 0,
          otpExpiresAt,
          isOtpVerified: false, // Always false for manual registration until OTP check
          ...(finalNumber && { phoneNumber: finalNumber }),
          ...(finalEmail && { email: finalEmail, isEmailVerified: false }),
          ...(hashedPassword && { password: hashedPassword }),
          $setOnInsert: {
            referralCode: `REF-${generateUniqueCode()}`,
            isComplete: false,
          },
        },
        { session, upsert: true, new: true, runValidators: true },
      )) as HydratedDocument<IUser>;

      await session.commitTransaction();
      const testMode = isOtpTestMode();
      if (!testMode)
        await this.deliverOtp(
          user._id.toString(),
          identity,
          role,
          generatedOtp,
          digest,
          "register",
        );
      await RedisCacheService.deleteByPattern(CacheKeys.userListPattern());
      return { user, ...(testMode ? { testOtp: generatedOtp } : {}) };
    } catch (error: any) {
      if (session.inTransaction()) await session.abortTransaction();
      if (error.code === 11000) {
        throw new Error("A verified user this phone number or email is already exists.");
      }
      throw error;
    } finally {
      session.endSession();
    }
  }

  static async socialAuth(
    role: Role,
    idToken: string,
    email?: string,
    userAgent?: string,
    ip?: string,
  ) {
    if (role !== Role.USER && role !== Role.COORDINATOR)
      throw new SocialAuthError("Role is not allowed for social sign-in.", 403);
    const identity = await verifyGoogleIdentity(idToken);
    if (email && email.trim().toLowerCase() !== identity.email)
      throw new SocialAuthError("Email does not match Google identity.", 401);
    try {
      let user = await User.findOne({ role, googleSubject: identity.subject });
      if (user && !user.isComplete && user.email !== identity.email)
        throw new SocialAuthError("Google email changed. Contact support.", 409);
      if (!user) {
        const existing = await User.findOne({ role, email: identity.email });
        if (existing) {
          if (!existing.isActive) throw new SocialAuthError("Account is deactivated.", 403);
          if (existing.googleSubject || existing.isEmailVerified !== true || !existing.isComplete) {
            throw new SocialAuthError(
              "Account already exists. Sign in using your existing method or contact support to link Google.",
              409,
            );
          }
          user = await User.findOneAndUpdate(
            {
              _id: existing._id,
              role,
              email: identity.email,
              isActive: true,
              isEmailVerified: true,
              isComplete: true,
              googleSubject: { $exists: false },
            },
            { $set: { googleSubject: identity.subject } },
            { new: true, runValidators: true },
          );
          if (!user) throw new SocialAuthError("Account changed. Please retry.", 409);
        } else {
          const counter = await Counter.findOneAndUpdate(
            { id: "userId" },
            { $inc: { seq: 1 } },
            { new: true, upsert: true },
          );
          if (!counter) throw new Error("Unable to allocate user reference");
          user = await User.create({
            role,
            email: identity.email,
            googleSubject: identity.subject,
            isEmailVerified: true,
            isOtpVerified: true,
            isComplete: false,
            userReference: `GX-${counter.seq.toString().padStart(4, "0")}`,
            referralCode: `REF-${generateUniqueCode()}`,
          });
        }
      }
      if (!user.isActive) throw new SocialAuthError("Account is deactivated.", 403);
      if (!user.isComplete) {
        const registrationToken = generateGrant();
        const updated = await User.findOneAndUpdate(
          { _id: user._id, googleSubject: identity.subject, isActive: true, isComplete: false },
          {
            $set: {
              isOtpVerified: true,
              isEmailVerified: true,
              otp: grantDigest("profile", registrationToken),
              otpExpiresAt: new Date(Date.now() + GRANT_TTL_MS),
              otpAttempts: 0,
            },
          },
          { new: true },
        );
        if (!updated) throw new SocialAuthError("Account changed. Please retry.", 409);
        await this.invalidateUserCache(updated._id.toString());
        return {
          user: {
            _id: updated._id,
            userId: updated._id,
            email: updated.email,
            role: updated.role,
            isComplete: false,
            isOtpVerified: true,
          },
          registrationToken,
          isNewUser: true,
        };
      }
      // An existing linked subject can log in after an app contact change;
      // only the exact provider-confirmed email is eligible for verification.
      if (user.email === identity.email && user.isEmailVerified !== true) {
        const verified = await User.findOneAndUpdate(
          {
            _id: user._id,
            googleSubject: identity.subject,
            email: identity.email,
            isActive: true,
            isComplete: true,
          },
          { $set: { isEmailVerified: true, isOtpVerified: true } },
          { new: true },
        );
        if (!verified) throw new SocialAuthError("Account changed. Please retry.", 409);
        user = verified;
      }
      await this.invalidateUserCache(user._id.toString());
      const sessionData = await this.generateUserSession(user, userAgent, ip);
      return { ...sessionData, isNewUser: false };
    } catch (error: any) {
      if (error.code === 11000)
        throw new SocialAuthError(
          "Account already exists. Please retry or use your existing sign-in method.",
          409,
        );
      throw error;
    }
  }

  private static async deliverOtp(
    userId: string,
    email: string,
    role: Role,
    otp: string,
    digest: string,
    purpose: "register" | "reset",
  ) {
    try {
      if (purpose === "register" && email.startsWith("sms:"))
        await sendRegistrationSms(email.slice(4), otp);
      else await EmailService.sendOtp(email, otp, purpose, role);
    } catch {
      // Compare-and-clear: never clear a newer challenge issued by another request.
      try {
        if (purpose === "register") {
          await User.updateOne(
            { _id: userId, otp: digest },
            { $set: { otp: null, otpExpiresAt: null } },
          );
        } else {
          await User.updateOne(
            { _id: userId, resetPasswordToken: digest },
            {
              $set: {
                resetPasswordToken: null,
                resetPasswordExpires: null,
                isResetVerified: false,
              },
            },
          );
        }
      } catch {
        console.error("[AUTH EMAIL] Failed to invalidate undelivered challenge");
      }
      throw email.startsWith("sms:") ? new SmsDeliveryError() : new EmailDeliveryError();
    }
  }

  static async verifyOtp(
    userId: string | undefined,
    otp: string,
    email: string | undefined,
    role?: Role,
  ): Promise<{ user: HydratedDocument<IUser>; resetToken?: string; registrationToken?: string }> {
    const invalid = () => new Error("OTP is invalid or has expired. Please request a new code.");
    if (userId) {
      const account = await User.findOne({ _id: userId, isComplete: false, isActive: true });
      if (!account || (!account.email && !account.phoneNumber)) throw invalid();
      const identity = account.email ?? `sms:${normalizeIndianPhone(account.phoneNumber!)}`;
      const digest = otpDigest("register", identity, account.role, otp);
      const registrationToken = generateGrant();
      const filter: QueryFilter<IUser> = {
        _id: account._id,
        ...(account.email
          ? { email: account.email }
          : { phoneNumber: account.phoneNumber!, email: null }),
        role: account.role,
        isComplete: false,
        isActive: true,
        otpExpiresAt: { $gt: new Date() },
        otpAttempts: { $lt: OTP_MAX_ATTEMPTS },
      };
      const result = await User.updateOne(
        { ...filter, otp: digest },
        {
          $set: {
            isOtpVerified: true,
            ...(account.email
              ? { isEmailVerified: true }
              : { verifiedPhoneNumber: account.phoneNumber }),
            otp: grantDigest("profile", registrationToken),
            otpExpiresAt: new Date(Date.now() + GRANT_TTL_MS),
          },
        },
      );
      if (result.matchedCount !== 1) {
        await User.updateOne(
          { ...filter, otp: { $regex: "^register:v1:" } },
          { $inc: { otpAttempts: 1 } },
        );
        throw invalid();
      }
      const user = await User.findById(account._id);
      if (!user) throw invalid();
      await this.invalidateUserCache(user._id.toString());
      return { user, registrationToken };
    }
    if (!email) throw invalid();
    const accounts = await User.find({
      email: email.toLowerCase(),
      ...passwordRecoveryEmailFilter(),
      isActive: true,
      isComplete: true,
      ...(role && { role }),
    }).limit(2);
    // Older callers may omit role only when there is exactly one account.
    if (accounts.length !== 1) throw invalid();
    const account = accounts[0]!;
    const accountEmail = account.email;
    if (!accountEmail) throw invalid();
    const digest = otpDigest("reset", accountEmail, account.role, otp);
    const resetToken = generateGrant();
    const filter = {
      _id: account._id,
      email: accountEmail,
      ...passwordRecoveryEmailFilter(),
      role: account.role,
      isActive: true,
      isComplete: true,
      resetPasswordExpires: { $gt: new Date() },
      resetOtpAttempts: { $lt: OTP_MAX_ATTEMPTS },
      isResetVerified: false,
    };
    const user = await User.findOneAndUpdate(
      { ...filter, resetPasswordToken: digest },
      {
        $set: {
          isResetVerified: true,
          isEmailVerified: true,
          resetPasswordToken: grantDigest("reset", resetToken),
          resetPasswordExpires: new Date(Date.now() + GRANT_TTL_MS),
        },
      },
      { new: true, includeResultMetadata: false },
    );
    if (!user) {
      await User.updateOne(
        { ...filter, resetPasswordToken: { $regex: "^reset:v1:" } },
        { $inc: { resetOtpAttempts: 1 } },
      );
      throw invalid();
    }
    await this.invalidateUserCache(user._id.toString());
    return { user, resetToken };
  }

  static async resendOtp(userId: string, email: string, role?: Role) {
    if (userId) {
      const account = await User.findOne({ _id: userId, isComplete: false, isActive: true });
      if (!account || (!account.email && !account.phoneNumber))
        throw new Error("Registration not found");
      const identity = account.email ?? `sms:${normalizeIndianPhone(account.phoneNumber!)}`;
      const otp = generateOtp();
      const digest = otpDigest("register", identity, account.role, otp);
      const filter: QueryFilter<IUser> = {
        _id: account._id,
        ...(account.email
          ? { email: account.email }
          : { phoneNumber: account.phoneNumber!, email: null }),
        isComplete: false,
        isActive: true,
        $and: [
          {
            $or: [
              { otpExpiresAt: null },
              { otpExpiresAt: { $lte: new Date(Date.now() + OTP_TTL_MS - OTP_COOLDOWN_MS) } },
            ],
          },
          {
            $or: [
              { isOtpVerified: false },
              { otpExpiresAt: null },
              { otpExpiresAt: { $lte: new Date() } },
            ],
          },
        ],
      };
      const result = await User.updateOne(filter, {
        $set: {
          otp: digest,
          otpExpiresAt: new Date(Date.now() + OTP_TTL_MS),
          otpAttempts: 0,
          isOtpVerified: false,
        },
      });
      if (result.matchedCount !== 1)
        throw Object.assign(new Error("Please wait before requesting another code"), {
          statusCode: 429,
        });
      const testMode = isOtpTestMode() && account.role !== Role.ADMIN;
      if (!testMode) await this.deliverOtp(userId, identity, account.role, otp, digest, "register");
      return {
        success: true,
        message: testMode
          ? "Test verification code generated"
          : "A new verification code has been sent to your registered contact",
        ...(testMode ? { testOtp: otp } : {}),
      };
    }
    if (email && role) return this.forgotPassword(email, role);
    throw new Error("Invalid resend type.");
  }

  static async loginUser(
    identifier: string,
    role: Role,
    password?: string,
    userAgent?: string,
    ip?: string,
  ): Promise<{ user: IUser; accessToken: string; refreshToken: string }> {
    if (!identifier?.trim()) {
      throw new Error("Email or phone number is required");
    }
    if (!password) {
      throw new Error("Password is required for manual login");
    }

    const normalizedIdentifier = identifier.trim();

    const phoneCandidates = /^(?:\+91|91)?[6-9]\d{9}$/.test(normalizedIdentifier)
      ? phoneAliases(normalizedIdentifier)
      : [normalizedIdentifier];
    const users = await User.find({
      role,
      $or: [
        { email: normalizedIdentifier.toLowerCase() },
        { phoneNumber: { $in: phoneCandidates } },
      ],
    })
      .select("+password")
      .limit(2);
    const user = users.length === 1 ? users[0] : null;

    if (!user || !user.password || !canUseLoginIdentifier(user, normalizedIdentifier)) {
      await AuditLogService.record({
        actorRole: "SYSTEM",
        action: "security.login.invalid_credentials",
        resourceType: "authentication",
        outcome: "DENIED",
      }).catch(() => console.error("Security audit write failed"));
      throw new Error("Invalid Credentials");
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      await AuditLogService.record({
        actorRole: "SYSTEM",
        action: "security.login.invalid_credentials",
        resourceType: "authentication",
        outcome: "DENIED",
      }).catch(() => console.error("Security audit write failed"));
      throw new Error("Invalid credentials");
    }

    // Status & Completeness Checks
    if (!user.isActive) throw new Error("Account is deactivated");
    if (!user.isOtpVerified) throw new Error("Please verify your account first.");
    if (!user.isComplete)
      throw new Error("Registration incomplete. Please finish setting up your profile.");

    const sessionData = await this.generateUserSession(user, userAgent, ip);

    // Non-blocking extra operation
    try {
      await BookingService.linkBeneficiaryBookingsToUser(user._id.toString());
    } catch (bookingError) {
      // Log the error so you can debug it later, but let the user log in anyway
      console.error("Failed to link beneficiary bookings:", bookingError);
    }

    return sessionData as unknown as {
      user: IUser;
      accessToken: string;
      refreshToken: string;
    };
  }

  static async refreshAccesToken(oldRefreshToken: string, userAgent: string, ip?: string) {
    try {
      if (!process.env.JWT_REFRESH_SECRET || !process.env.JWT_ACCESS_SECRET)
        throw new Error("Authentication configuration missing");
      // Verify JWT string
      const decoded = jwt.verify(oldRefreshToken, process.env.JWT_REFRESH_SECRET as string, {
        algorithms: ["HS256"],
      }) as unknown as { userId: string; familyId: string };

      if (
        !decoded ||
        typeof decoded.userId !== "string" ||
        !/^[a-fA-F0-9]{24}$/.test(decoded.userId) ||
        typeof decoded.familyId !== "string" ||
        !decoded.familyId
      )
        throw new RefreshAuthError(403, "Invalid refresh token payload");
      const family = { userId: decoded.userId, familyId: decoded.familyId };
      const digest = refreshDigest(oldRefreshToken);
      const session = await Session.findOne({ ...family, expiresAt: { $gt: new Date() } });
      if (!session) throw new RefreshAuthError(403, "Session expired. Please login again.");

      if (!matchesRefreshToken(session.refreshToken, oldRefreshToken)) {
        // A bounded conflict window suppresses false revocation only. It never
        // returns credentials or accepts a previously rotated token.
        if (
          session.previousRefreshDigest === digest &&
          session.rotatedAt &&
          Date.now() - session.rotatedAt.getTime() < 5000
        ) {
          throw new RefreshAuthError(409, "Refresh already rotated. Use the latest token.");
        }
        // Compare-and-delete prevents a stale read from revoking a changed session.
        const revoked = await Session.deleteOne({
          _id: session._id,
          refreshToken: session.refreshToken,
          expiresAt: { $gt: new Date() },
        });
        if (revoked.deletedCount !== 1)
          throw new RefreshAuthError(409, "Refresh already rotated. Use the latest token.");
        await AuditLogService.record({
          actorRole: "SYSTEM",
          action: "security.refresh.reuse_detected",
          resourceType: "user",
          resourceId: decoded.userId,
          outcome: "SUCCESS",
        }).catch(() => console.error("Security audit write failed"));
        const affectedUser = await User.findById(decoded.userId).select("_id role email");
        if (affectedUser) {
          await this.sendAuthNotificationSafely({
            recipientId: affectedUser._id.toString(),
            recipientRole: affectedUser.role,
            templateCode: "AUTH_SECURITY_SESSION_REVOKED",
            dedupeKey: `AUTH:SECURITY:REFRESH_REUSE:${decoded.familyId}`,
            email: Boolean(affectedUser.email),
            push: true,
          });
        }
        throw new RefreshAuthError(
          403,
          "Security Alert: Refresh token reuse detected. Affected session revoked",
        );
      }

      // Generate New Pair
      const user = await User.findById(decoded.userId);
      if (!user || !user.isActive) throw new RefreshAuthError(403, "User inactive or not found.");

      const newAccessToken = jwt.sign(
        { userId: user._id, role: user.role, familyId: decoded.familyId },
        process.env.JWT_ACCESS_SECRET as string,
        { expiresIn: "15m" },
      );

      const newRefreshToken = jwt.sign(
        { userId: user._id, familyId: decoded.familyId, jti: crypto.randomUUID() },
        process.env.JWT_REFRESH_SECRET as string,
        { expiresIn: "30d" },
      );

      // Rotation: Replace old token with the new one in the same session document
      const rotated = await Session.updateOne(
        { _id: session._id, refreshToken: session.refreshToken, expiresAt: { $gt: new Date() } },
        {
          $set: {
            refreshToken: storedRefreshToken(newRefreshToken),
            previousRefreshDigest: digest,
            rotatedAt: new Date(),
            deviceInfo: userAgent,
            ipAddress: ip ?? session.ipAddress ?? "unknown",
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        },
      );
      if (rotated.modifiedCount !== 1) {
        throw new RefreshAuthError(409, "Refresh already rotated. Use the latest token.");
      }

      return { accessToken: newAccessToken, refreshToken: newRefreshToken };
    } catch (error: any) {
      if (error.name === "TokenExpiredError") {
        await Session.deleteOne({
          refreshToken: { $in: [oldRefreshToken, storedRefreshToken(oldRefreshToken)] },
          expiresAt: { $lte: new Date() },
        });
      }
      if (error instanceof jwt.JsonWebTokenError)
        throw new RefreshAuthError(403, "Invalid or expired refresh token");
      throw error;
    }
  }

  static async logoutUser(refreshToken: string, allDevices: boolean = false) {
    if (typeof refreshToken !== "string" || !refreshToken) return { success: true };
    let decoded: { userId: string; familyId: string };
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET as string, {
        algorithms: ["HS256"],
      }) as typeof decoded;
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) return { success: true };
      throw error;
    }
    if (
      !decoded ||
      typeof decoded.userId !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(decoded.userId) ||
      typeof decoded.familyId !== "string" ||
      !decoded.familyId
    )
      return { success: true };
    const current = {
      userId: decoded.userId,
      familyId: decoded.familyId,
      refreshToken: { $in: [refreshToken, storedRefreshToken(refreshToken)] },
      expiresAt: { $gt: new Date() },
    };
    // A stale or revoked credential must not authorize global logout.
    const revoked = await Session.deleteOne(current);
    if (allDevices === true && revoked.deletedCount === 1) {
      await Session.deleteMany({ userId: decoded.userId });
    }
    return { success: true };
  }

  static async forgotPassword(email: string, role: Role) {
    const normalized = email.toLowerCase();
    const otp = generateOtp();
    const digest = otpDigest("reset", normalized, role, otp);
    const user = await User.findOneAndUpdate(
      {
        email: normalized,
        role,
        ...passwordRecoveryEmailFilter(),
        isActive: true,
        isComplete: true,
        $and: [
          {
            $or: [
              { resetPasswordExpires: null },
              {
                resetPasswordExpires: { $lte: new Date(Date.now() + OTP_TTL_MS - OTP_COOLDOWN_MS) },
              },
            ],
          },
          {
            $or: [
              { isResetVerified: false },
              { resetPasswordExpires: null },
              { resetPasswordExpires: { $lte: new Date() } },
              { resetPasswordToken: { $not: /^reset:grant:v1:/ } },
            ],
          },
        ],
      },
      {
        $set: {
          resetPasswordToken: digest,
          resetPasswordExpires: new Date(Date.now() + OTP_TTL_MS),
          resetOtpAttempts: 0,
          isResetVerified: false,
        },
      },
      { new: true },
    );
    const result = {
      success: true,
      message: "If an eligible account exists, a reset code will be sent to its email.",
    };
    if (user && canExposeResetOtp(normalized, role)) {
      return { ...result, message: "Test password reset code generated", testOtp: otp };
    }
    if (user) await this.deliverOtp(user._id.toString(), normalized, role, otp, digest, "reset");
    return result;
  }

  static async resetPassword(userId: string, newPassword: string, resetToken: string) {
    const digest = grantDigest("reset", resetToken);
    const password = await bcrypt.hash(newPassword, 10);
    const session = await mongoose.startSession();
    let user: HydratedDocument<IUser>;
    try {
      session.startTransaction();
      const updated = await User.findOneAndUpdate(
        {
          _id: userId,
          ...passwordRecoveryEmailFilter(),
          isActive: true,
          isComplete: true,
          isResetVerified: true,
          resetPasswordToken: digest,
          resetPasswordExpires: { $gt: new Date() },
        },
        {
          $set: {
            password,
            isResetVerified: false,
            resetPasswordToken: null,
            resetPasswordExpires: null,
            resetOtpAttempts: 0,
          },
        },
        { new: true, session },
      );
      if (!updated)
        throw new Error("Action unauthorized or session expired. Please verify your OTP again.");
      user = updated;
      await Session.deleteMany({ userId: user._id }, { session });
      await session.commitTransaction();
    } catch (error) {
      if (session.inTransaction()) await session.abortTransaction();
      throw error;
    } finally {
      await session.endSession();
    }
    await this.invalidateUserCache(user._id.toString());

    await this.sendAuthNotificationSafely({
      recipientId: user._id.toString(),
      recipientRole: user.role,
      templateCode: "AUTH_PASSWORD_UPDATED",
      variables: { action: "reset" },
      dedupeKey: `AUTH:PASSWORD_RESET:${user._id}:${user.updatedAt.getTime()}`,
      email: Boolean(user.email),
      push: true,
    });

    return { success: true, message: "Password updated sucessfully" };
  }

  static async changePassword(userId: string, oldPassword: string, newPassword: string) {
    // Find user with valid token
    const user = await User.findOne({ _id: userId }).select("+password");

    if (!user) {
      throw new Error("User not found");
    }
    if (!user.password) {
      throw new Error("Password not set for this account (Social Login?)");
    }

    const isMatch = await bcrypt.compare(oldPassword, user.password);
    if (!isMatch) throw new Error("Invalid Current Password");

    const isSamePassword = await bcrypt.compare(newPassword, user.password);
    if (isSamePassword) throw new Error("New password cannot be the same as the old one");

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.isResetVerified = false;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    user.resetOtpAttempts = 0;
    await user.save();

    // security: Invalidate all existing sessions
    await Session.deleteMany({ userId: user._id });

    await this.sendAuthNotificationSafely({
      recipientId: user._id.toString(),
      recipientRole: user.role,
      templateCode: "AUTH_PASSWORD_UPDATED",
      variables: { action: "changed" },
      dedupeKey: `AUTH:PASSWORD_CHANGED:${user._id}:${user.updatedAt.getTime()}`,
      email: Boolean(user.email),
      push: true,
    });

    return { success: true, message: "Password updated sucessfully" };
  }

  static async GetAllUsers(
    page: number = 1,
    limit: number = 40,
    role?: Role,
    isComplete?: boolean,
    isActive?: boolean,
    search?: string,
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc",
  ) {
    const cacheKey = CacheKeys.userList({
      page,
      limit,
      role,
      isComplete,
      isActive,
      search,
      sortBy,
      sortOrder,
    });

    return RedisCacheService.getOrSet({
      key: cacheKey,
      ttlSeconds: CACHE_TTL_SECONDS.USER_LIST,
      loader: async () => {
        try {
          const skip = (page - 1) * limit;
          const filter: Record<string, any> = {};

          filter.role = role ?? {
            $in: [Role.USER, Role.COORDINATOR],
          };

          if (typeof isComplete === "boolean") {
            filter.isComplete = isComplete;
          }
          if (typeof isActive === "boolean") {
            filter.isActive = isActive;
          }

          const isTextSearch = !!search?.trim() && search.trim().length > 4;
          if (search?.trim()) {
            const term = search.trim();

            if (isTextSearch) {
              filter.$text = { $search: term };
            } else {
              filter.$or = [
                { fullName: { $regex: `^${escapeRegex(term)}`, $options: "i" } },
                { email: { $regex: `^${escapeRegex(term)}`, $options: "i" } },
                { phoneNumber: { $regex: `^${escapeRegex(term)}`, $options: "i" } },
                { userReference: { $regex: `^${escapeRegex(term)}`, $options: "i" } },
              ];
            }
          }

          let sortCriteria: Record<string, any> = {};

          if (isTextSearch && sortBy === "relevance") {
            sortCriteria = { score: { $meta: "textScore" } };
          } else {
            sortCriteria[sortBy] = sortOrder === "desc" ? -1 : 1;

            if (sortBy !== "createdAt") {
              sortCriteria.createdAt = -1;
            }
          }

          sortCriteria._id = -1;

          const [users, total] = await Promise.all([
            User.find(filter)
              .select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires")
              .sort(sortCriteria)
              .skip(skip)
              .limit(limit)
              .lean(),
            User.countDocuments(filter),
          ]);

          return { users, pagination: { total, page, limit, pages: Math.ceil(total / limit) } };
        } catch (error: any) {
          throw new Error(error.message || "Failed to fetch users");
        }
      },
    });
  }

  static async GetUserById(userId: string) {
    return RedisCacheService.getOrSet({
      key: CacheKeys.userDetail(userId),
      ttlSeconds: CACHE_TTL_SECONDS.USER_DETAIL,

      loader: async () => {
        try {
          const user = await User.findById(userId)
            .select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires")
            .populate({
              path: "coordinatorProfile.serviceableLocations.locationId",
              select: "_id name",
            })
            .lean();

          if (!user) {
            throw new Error("User not found with the provided ID");
          }

          return user;
        } catch (error: any) {
          if (error.name === "CastError") {
            throw new Error("Invalid User ID format");
          }

          throw error;
        }
      },
    });
  }

  static async GetUserByEmailOrPhone(identifier: string, role: Role) {
    try {
      const user = await User.findOne({
        $or: [
          { email: identifier.toLowerCase(), role },
          { phoneNumber: identifier, role },
        ],
      })
        .select("-password -otp -resetPasswordToken -resetPasswordExpires")
        .lean();
      if (!user) {
        throw new Error(`No ${role} account found with these credentials.`);
      }

      return user;
    } catch (error: any) {
      throw new Error(error.message || "Failed to fetch user");
    }
  }

  static async deactivateUser(userId: string, status: boolean, authorizedRoles: Role[]) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const user = await User.findOneAndUpdate(
        {
          _id: userId,
          role: {
            $in: authorizedRoles.filter((role) => role === Role.USER || role === Role.COORDINATOR),
          },
        },
        { $set: { isActive: status } },
        { session, new: true, runValidators: true },
      );

      if (!user) {
        throw new Error("User not found");
      }
      if (!status) {
        await Session.deleteMany({ userId }, { session });
      }

      await session.commitTransaction();
      await this.invalidateUserCache(userId);

      await this.sendAuthNotificationSafely({
        recipientId: user._id.toString(),
        recipientRole: user.role,
        templateCode: "AUTH_ACCOUNT_STATUS_CHANGED",
        variables: { accountStatus: status ? "activated" : "deactivated" },
        dedupeKey: `AUTH:ACCOUNT_STATUS:${user._id}:${status}:${user.updatedAt.getTime()}`,
        email: Boolean(user.email),
        push: true,
      });

      return user;
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      await session.endSession();
    }
  }

  static async completeProfile(
    userId: string,
    fullName: string,
    dob?: Date,
    gender?: Gender,
    referralCode?: string,
    password?: string,
    profileImage?: string,
    userAgent?: string,
    ip?: string,
    email?: string,
    phoneNumber?: string,
    caste?: Caste,
    gotra?: Gotra,
    registrationToken?: string,
    authenticatedUserId?: string,
  ) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const user = await User.findById(userId)
        .select("+otp +otpExpiresAt +password")
        .session(session);
      if (!user) {
        throw new Error("User not found. Please register first.");
      }
      if (!user.isOtpVerified) {
        throw new Error("Please verify your OTP before completing your profile.");
      }
      if (user.isComplete) {
        throw new Error("Profile is already complete.");
      }
      if (!user.isActive) throw new Error("Account is deactivated");
      const manualGrant = user.otp?.startsWith("profile:grant:v1:");
      if (manualGrant) {
        if (
          !registrationToken ||
          user.otp !== grantDigest("profile", registrationToken) ||
          !user.otpExpiresAt ||
          user.otpExpiresAt <= new Date()
        )
          throw new Error("Registration verification expired. Please request a new OTP.");
        if (!password && !user.password && !user.googleSubject)
          throw new Error("Please set your password to complete registration");
      } else if (authenticatedUserId !== userId) {
        throw new Error(
          "Registration verification is required. Please request a new OTP or sign in again.",
        );
      }
      const secondaryEmail = email?.trim().toLowerCase();
      const addingSecondaryEmail = Boolean(
        secondaryEmail && !user.email && user.phoneNumber && manualGrant,
      );
      if (secondaryEmail && secondaryEmail !== user.email?.toLowerCase() && !addingSecondaryEmail)
        throw new Error("Email must be verified separately before it can be changed.");
      const secondaryPhone = phoneNumber ? normalizeIndianPhone(phoneNumber) : undefined;
      const addingSecondaryPhone = Boolean(
        secondaryPhone &&
        !user.phoneNumber &&
        user.email &&
        user.isEmailVerified === true &&
        manualGrant,
      );
      if (
        secondaryPhone &&
        !addingSecondaryPhone &&
        (!user.phoneNumber || secondaryPhone !== normalizeIndianPhone(user.phoneNumber))
      )
        throw new Error("Phone number must be verified separately before it can be changed.");
      // Enrollment accepts optional contact input only as a client-side follow-up hint.
      // Do not reserve another person's address or phone before proving ownership.
      const pendingContact =
        addingSecondaryEmail && secondaryEmail
          ? { type: "EMAIL" as const, email: secondaryEmail }
          : addingSecondaryPhone && secondaryPhone
            ? { type: "PHONE" as const, phoneNumber: secondaryPhone }
            : undefined;

      let referredById: Types.ObjectId | null = null;

      if (referralCode && !user.referredBy) {
        const referrer = await User.findOne({
          referralCode: referralCode.trim().toUpperCase(),
          role: Role.USER,
          isActive: true,
        }).session(session);

        if (referrer) {
          // Prevent self-referral
          if (referrer._id.toString() === userId.toString()) {
            throw new Error("You cannot use your own referral code.");
          }
          referredById = referrer._id as Types.ObjectId;
        } else {
          throw new Error("Invalid referral code.");
        }
      }

      let hashedPassword;
      if (password) {
        const salt = await bcrypt.genSalt(10);
        hashedPassword = await bcrypt.hash(password, salt);
      }

      const updatedUser = await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            fullName,
            gender,
            dob,
            profileImage,
            isComplete: true,
            otp: null,
            otpExpiresAt: null,
            otpAttempts: 0,

            ...(hashedPassword && { password: hashedPassword }),
            ...(referredById && { referredBy: referredById }),
            ...(caste && { caste }),
            ...(gotra && { gotra }),
            ...(user.role === Role.COORDINATOR && {
              coordinatorProfile: {
                averageRating: 0,
                totalRatings: 0,
                ratingSum: 0,
                totalCompletedBookings: 0,
                totalAssignedBookings: 0,
                acceptanceRate: 0,
                approvalStatus: ApprovalStatus.PENDING,
                approvalRejectionReason: null,
                availabilityStatus: AvailabilityStatus.AVAILABLE,
                maxDailyBookings: 5,
                autoAssignmentEnabled: true,
                serviceableLocations: [],
              },
            }),
          },
        },
        {
          new: true,
          runValidators: true,
          session,
        },
      ).lean();

      if (!updatedUser) throw new Error("Update failed.");

      // Session & Token Generation
      const familyId = crypto.randomUUID();

      const accessToken = jwt.sign(
        { userId: updatedUser._id, role: updatedUser.role, familyId },
        process.env.JWT_ACCESS_SECRET as string,
        { expiresIn: "15m" },
      );
      const refreshToken = jwt.sign(
        { userId: updatedUser._id, familyId: familyId, jti: crypto.randomUUID() },
        process.env.JWT_REFRESH_SECRET as string,
        { expiresIn: "30d" },
      );

      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 30);

      await Session.create(
        [
          {
            userId: updatedUser._id,
            refreshToken: storedRefreshToken(refreshToken),
            deviceInfo: userAgent || "unknown",
            familyId: familyId,
            expiresAt,
            ...(ip && { ipAddress: ip }),
          },
        ],
        { session },
      );

      const userWithoutPassword = { ...updatedUser };
      delete userWithoutPassword.password;
      delete userWithoutPassword.otp;
      delete userWithoutPassword.otpExpiresAt;
      delete userWithoutPassword.resetPasswordToken;
      delete userWithoutPassword.resetPasswordExpires;
      delete userWithoutPassword.otpAttempts;
      delete userWithoutPassword.resetOtpAttempts;

      await session.commitTransaction();

      await this.invalidateUserCache(updatedUser._id.toString());

      await AccountEmailService.notify(
        userId,
        updatedUser.role,
        updatedUser.role === Role.COORDINATOR ? "AUTH_COORDINATOR_WELCOME" : "AUTH_WELCOME",
        userId,
        Boolean(updatedUser.email && updatedUser.isEmailVerified === true),
      );
      if (updatedUser.role === Role.COORDINATOR)
        await AccountEmailService.notifyAdmins(
          "coordinator.approve",
          "AUTH_COORDINATOR_PENDING_ADMIN",
          userId,
        );

      // Non-blocking extra operation
      try {
        await BookingService.linkBeneficiaryBookingsToUser(updatedUser._id.toString());
      } catch (bookingError) {
        // Log the error for debugging, but don't stop the return flow
        console.error(
          "Failed to link beneficiary bookings during profile completion:",
          bookingError,
        );
      }

      return {
        user: {
          ...userWithoutPassword,
          ...contactVerificationStatus(userWithoutPassword),
        } as unknown as IUser,
        accessToken,
        refreshToken,
        ...(pendingContact ? { pendingContact } : {}),
      };
    } catch (error: any) {
      await session.abortTransaction();

      if (error.code === 11000 && error.keyValue) {
        const keys = Object.keys(error.keyValue);
        const duplicateField = keys.length > 0 ? keys[0] : null;

        if (duplicateField === "email") {
          throw new Error("This email is already registered.");
        }
        if (duplicateField === "phoneNumber") {
          throw new Error("This phone number is already in use.");
        }

        throw new Error(`${duplicateField} already exists.`);
      }

      if (error.name === "ValidationError") {
        const messages = Object.values(error.errors).map((val: any) => val.message);
        throw new Error(`Validation failed: ${messages.join(", ")}`);
      }

      throw error;
    } finally {
      session.endSession();
    }
  }

  static async updateProfile(
    userId: string,
    updateData: {
      fullName?: string;
      dob?: Date;
      gender?: string;
      profileImage?: string;
      savedLocations?: string[];
    },
  ) {
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: updateData },
      { new: true, runValidators: true },
    )
      .select("-password -otp -otpExpiresAt -resetPasswordToken -resetPasswordExpires")
      .populate("coordinatorProfile.serviceableLocations.locationId");
    if (!updatedUser) {
      throw new Error("User not found");
    }

    await this.invalidateUserCache(userId);
    return updatedUser;
  }

  static async uploadVerificationDocuments(
    userId: string,
    docs: {
      aadharCard?: string;
      panCard?: string;
      bankPassbook?: string;
      accountNumber?: string;
      accountName?: string;
      bankName?: string;
      ifscCode?: string;
    },
  ) {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error("User not found");
    }

    const updatePayload: Record<string, unknown> = {};

    const isIdentityDocumentSubmitted = docs.aadharCard !== undefined || docs.panCard !== undefined;
    const isBankDocumentSubmitted = docs.bankPassbook !== undefined;

    // IDENTITY DOCUMENTS Every new Aadhaar or PAN submission must be verified again.
    if (isIdentityDocumentSubmitted) {
      updatePayload["documentVerification.status"] = VerificationStatus.PENDING;
      updatePayload["documentVerification.rejectionReason"] = null;
      updatePayload.isDocumentVerified = false;

      if (docs.aadharCard !== undefined) {
        updatePayload["documentVerification.aadharCard"] = docs.aadharCard;
      }
      if (docs.panCard !== undefined) {
        updatePayload["documentVerification.panCard"] = docs.panCard;
      }

      // Coordinator approval was based on the previous identity documents, so identity re-submission requires coordinator approval again.
      if (user.role === Role.COORDINATOR && user.coordinatorProfile) {
        updatePayload["coordinatorProfile.approvalStatus"] = ApprovalStatus.PENDING;
        updatePayload["coordinatorProfile.approvalRejectionReason"] = null;
        updatePayload["coordinatorProfile.autoAssignmentEnabled"] = false;
      }
    }

    // BANK DOCUMENTS New bank details must be verified again, but the coordinator's working approval is not removed.
    if (isBankDocumentSubmitted) {
      updatePayload["bankDocumentVerification.status"] = VerificationStatus.PENDING;
      updatePayload["bankDocumentVerification.rejectionReason"] = null;
      updatePayload.isBankDocumentVerified = false;
      updatePayload["bankDocumentVerification.bankPassbook"] = docs.bankPassbook;
      updatePayload["bankDocumentVerification.accountNumber"] = docs.accountNumber;
      updatePayload["bankDocumentVerification.accountName"] = docs.accountName;
      updatePayload["bankDocumentVerification.bankName"] = docs.bankName;
      updatePayload["bankDocumentVerification.ifscCode"] = docs.ifscCode;
    }

    if (Object.keys(updatePayload).length === 0) {
      throw new Error("No valid verification documents provided");
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: updatePayload },
      { new: true, runValidators: true },
    ).select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires");
    if (!updatedUser) {
      throw new Error("User not found");
    }

    await this.invalidateUserCache(userId);
    return updatedUser;
  }

  static async updateVerificationStatus(
    userId: string,
    type: "document" | "bank",
    status: VerificationStatus.APPROVED | VerificationStatus.REJECTED,
    rejectionReason: string | undefined,
    authorizedRoles: Role[],
  ) {
    const user = await User.findOne({
      _id: userId,
      role: {
        $in: authorizedRoles.filter((role) => role === Role.USER || role === Role.COORDINATOR),
      },
    });
    if (!user) {
      throw new Error("User not found");
    }

    if (status === VerificationStatus.REJECTED && !rejectionReason?.trim()) {
      throw new Error("Rejection reason is required when rejecting verification");
    }

    if (type === "document") {
      const hasIdentityDocument =
        Boolean(user.documentVerification?.aadharCard) ||
        Boolean(user.documentVerification?.panCard);

      if (status === VerificationStatus.APPROVED && !hasIdentityDocument) {
        throw new Error(
          "Identity verification cannot be approved because no Aadhaar or PAN document has been submitted",
        );
      }

      user.documentVerification.status = status;
      user.documentVerification.rejectionReason =
        status === VerificationStatus.REJECTED ? rejectionReason!.trim() : null;
      user.isDocumentVerified = status === VerificationStatus.APPROVED;

      // Verifying identity documents does not automatically approve the coordinator. Coordinator approval remains a separate admin action.
      if (
        status === VerificationStatus.REJECTED &&
        user.role === Role.COORDINATOR &&
        user.coordinatorProfile
      ) {
        user.coordinatorProfile.approvalStatus = ApprovalStatus.PENDING;
        user.coordinatorProfile.autoAssignmentEnabled = false;
      }
    }

    if (type === "bank") {
      const hasCompleteBankDetails =
        Boolean(user.bankDocumentVerification?.bankPassbook) &&
        Boolean(user.bankDocumentVerification?.accountNumber) &&
        Boolean(user.bankDocumentVerification?.accountName) &&
        Boolean(user.bankDocumentVerification?.bankName) &&
        Boolean(user.bankDocumentVerification?.ifscCode);

      if (status === VerificationStatus.APPROVED && !hasCompleteBankDetails) {
        throw new Error(
          "Bank verification cannot be approved because complete bank details have not been submitted",
        );
      }

      user.bankDocumentVerification.status = status;
      user.bankDocumentVerification.rejectionReason =
        status === VerificationStatus.REJECTED ? rejectionReason!.trim() : null;
      user.isBankDocumentVerified = status === VerificationStatus.APPROVED;

      // Do not change coordinator approval here. Bank verification controls payouts, not the coordinator's permission to work.
    }

    await this.invalidateUserCache(userId);
    await user.save();

    const verificationLabel = type === "document" ? "identity document" : "bank";

    const verificationDetails =
      status === VerificationStatus.REJECTED
        ? `Reason: ${rejectionReason!.trim()}`
        : `Your ${verificationLabel} verification has been approved.`;
    await this.sendAuthNotificationSafely({
      recipientId: user._id.toString(),
      recipientRole: user.role,
      templateCode: "AUTH_VERIFICATION_STATUS_CHANGED",
      variables: {
        verificationType: verificationLabel,
        status: status.toLowerCase(),
        details: verificationDetails,
      },
      dedupeKey: `AUTH:VERIFICATION:${user._id}:${type}:${status}:${user.updatedAt.getTime()}`,
      email: Boolean(user.email),
      push: true,
    });

    return User.findById(userId)
      .select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires")
      .lean();
  }

  static async getCurrentUser(userId: string) {
    const currentUser = await RedisCacheService.getOrSet({
      key: CacheKeys.currentUser(userId),
      ttlSeconds: CACHE_TTL_SECONDS.CURRENT_USER,

      loader: async () => {
        const user = await User.findById(userId)
          .select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires")
          .populate("coordinatorProfile.serviceableLocations.locationId")
          .lean();
        if (!user) {
          throw new Error("User not found");
        }
        return user;
      },
    });
    return { ...currentUser, ...contactVerificationStatus(currentUser) };
  }

  static async updateCoordinatorApproval(
    coordinatorId: string,
    status: ApprovalStatus,
    rejectionReason?: string,
  ) {
    const coordinator = await User.findOne({ _id: coordinatorId, role: Role.COORDINATOR });
    if (!coordinator) {
      throw new Error("Coordinator not found");
    }
    if (!coordinator.coordinatorProfile) {
      throw new Error("Coordinator profile has not been created");
    }

    if (status === ApprovalStatus.REJECTED && !rejectionReason?.trim()) {
      throw new Error("Rejection reason is required when rejecting a coordinator");
    }

    // Identity verification is mandatory. Bank verification is not required to approve the coordinator.
    if (status === ApprovalStatus.APPROVED) {
      if (!coordinator.isOtpVerified) {
        throw new Error("Coordinator account must be OTP verified before approval");
      }
      if (!coordinator.isComplete) {
        throw new Error("Coordinator profile must be completed before approval");
      }
      if (!coordinator.isActive) {
        throw new Error("Inactive coordinator cannot be approved");
      }
      if (!coordinator.isDocumentVerified) {
        throw new Error("Coordinator identity documents must be verified before approval");
      }
    }

    coordinator.coordinatorProfile.approvalStatus = status;
    coordinator.coordinatorProfile.approvalRejectionReason =
      status === ApprovalStatus.REJECTED ? rejectionReason!.trim() : null;

    // Only approved coordinators are eligible for automatic assignment.
    coordinator.coordinatorProfile.autoAssignmentEnabled = status === ApprovalStatus.APPROVED;

    // Pending or rejected coordinators cannot receive automatic assignments.
    if (status !== ApprovalStatus.APPROVED) {
      coordinator.coordinatorProfile.autoAssignmentEnabled = false;
    }

    await coordinator.save();
    await this.invalidateUserCache(coordinatorId);

    const approvalDetails =
      status === ApprovalStatus.REJECTED
        ? `Reason: ${rejectionReason!.trim()}`
        : "Your coordinator account is approved and eligible for assignments.";

    await this.sendAuthNotificationSafely({
      recipientId: coordinator._id.toString(),
      recipientRole: Role.COORDINATOR,
      templateCode: "AUTH_COORDINATOR_APPROVAL_CHANGED",
      variables: { status: status.toLowerCase(), details: approvalDetails },
      dedupeKey: `AUTH:COORDINATOR_APPROVAL:${coordinator._id}:${status}:${coordinator.updatedAt.getTime()}`,
      email: Boolean(coordinator.email),
      push: true,
    });

    return User.findById(coordinatorId)
      .select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires")
      .populate("coordinatorProfile.serviceableLocations.locationId")
      .lean();
  }

  static async updateCoordinatorAvailability(
    coordinatorId: string,
    availabilityStatus: AvailabilityStatus,
  ) {
    const coordinator = await User.findOne({ _id: coordinatorId, role: Role.COORDINATOR });
    if (!coordinator) {
      throw new Error("Coordinator not found");
    }
    if (!coordinator.coordinatorProfile) {
      throw new Error("Coordinator profile has not been created");
    }
    if (coordinator.coordinatorProfile.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new Error("Coordinator must be approved before changing availability");
    }

    coordinator.coordinatorProfile.availabilityStatus = availabilityStatus;
    coordinator.coordinatorProfile.lastAvailabilityChangedAt = new Date();

    await coordinator.save();
    await this.invalidateUserCache(coordinatorId);

    return {
      availabilityStatus: coordinator.coordinatorProfile.availabilityStatus,
      lastAvailabilityChangedAt: coordinator.coordinatorProfile.lastAvailabilityChangedAt,
    };
  }

  static async updateCoordinatorSettings(
    coordinatorId: string,
    settings: { maxDailyBookings?: number; autoAssignmentEnabled?: boolean },
  ) {
    const coordinator = await User.findOne({ _id: coordinatorId, role: Role.COORDINATOR });
    if (!coordinator) {
      throw new Error("Coordinator not found");
    }
    if (!coordinator.coordinatorProfile) {
      throw new Error("Coordinator profile has not been created");
    }

    if (settings.maxDailyBookings !== undefined) {
      coordinator.coordinatorProfile.maxDailyBookings = settings.maxDailyBookings;
    }

    if (settings.autoAssignmentEnabled) {
      if (coordinator.coordinatorProfile.approvalStatus !== ApprovalStatus.APPROVED) {
        throw new Error("Auto-assignment cannot be enabled until the coordinator is approved");
      }

      if (!coordinator.isDocumentVerified) {
        throw new Error("Auto-assignment cannot be enabled until identity documents are verified");
      }

      if (!coordinator.isActive) {
        throw new Error("Auto-assignment cannot be enabled for an inactive coordinator");
      }
    }

    await coordinator.save();
    await this.invalidateUserCache(coordinatorId);

    return {
      maxDailyBookings: coordinator.coordinatorProfile.maxDailyBookings,
      autoAssignmentEnabled: coordinator.coordinatorProfile.autoAssignmentEnabled,
    };
  }

  static async updateCoordinatorServiceableLocations(
    coordinatorId: string,
    serviceableLocations: {
      locationId: string | Types.ObjectId;
      caste?: Caste[];
      gotra?: Gotra[];
    }[],
  ) {
    const coordinator = await User.findOne({ _id: coordinatorId, role: Role.COORDINATOR });
    if (!coordinator) {
      throw new Error("Coordinator not found");
    }
    if (!coordinator.coordinatorProfile) {
      throw new Error("Coordinator profile has not been created");
    }

    coordinator.coordinatorProfile.serviceableLocations = serviceableLocations.map((location) => ({
      locationId: new mongoose.Types.ObjectId(location.locationId),
      caste: location.caste ?? [],
      gotra: location.gotra ?? [],
    }));

    await coordinator.save();
    await this.invalidateUserCache(coordinatorId);

    const updatedCoordinator = await User.findById(coordinatorId)
      .select("-password -otp -otpExpiresAt -resetPasswordToken -resetPasswordExpires")
      .populate("coordinatorProfile.serviceableLocations.locationId")
      .lean();
    return updatedCoordinator;
  }

  static async getCoordinatorById(coordinatorId: string) {
    return RedisCacheService.getOrSet({
      key: CacheKeys.coordinatorDetail(coordinatorId),
      ttlSeconds: CACHE_TTL_SECONDS.COORDINATOR_DETAIL,

      loader: async () => {
        const coordinator = await User.findOne({
          _id: coordinatorId,
          role: Role.COORDINATOR,
        })
          .select("-password -otp -otpExpiresAt " + "-resetPasswordToken -resetPasswordExpires")
          .populate({
            path: "coordinatorProfile.serviceableLocations.locationId",
            select: "_id name",
          })
          .lean();

        if (!coordinator) {
          throw new Error("Coordinator not found");
        }

        return coordinator;
      },
    });
  }

  static async getCoordinators(filters: {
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
  }) {
    const {
      page = 1,
      limit = 20,
      approvalStatus,
      availabilityStatus,
      locationId,
      caste,
      gotra,
      autoAssignmentEnabled,
      minimumRating,
      search,
      sortBy = "createdAt",
      sortOrder = "desc",
    } = filters;

    const cacheKey = CacheKeys.coordinatorList({
      page,
      limit,
      approvalStatus,
      availabilityStatus,
      locationId,
      caste,
      gotra,
      autoAssignmentEnabled,
      minimumRating,
      search,
      sortBy,
      sortOrder,
    });

    return RedisCacheService.getOrSet({
      key: cacheKey,
      ttlSeconds: CACHE_TTL_SECONDS.COORDINATOR_LIST,

      loader: async () => {
        const skip = (page - 1) * limit;
        const query: Record<string, unknown> = { role: Role.COORDINATOR };

        if (approvalStatus) {
          query["coordinatorProfile.approvalStatus"] = approvalStatus;
        }
        if (availabilityStatus) {
          query["coordinatorProfile.availabilityStatus"] = availabilityStatus;
        }

        if (locationId || caste || gotra) {
          const locationMatch: Record<string, unknown> = {};

          if (locationId) {
            locationMatch.locationId = new mongoose.Types.ObjectId(locationId);
          }
          if (caste) {
            locationMatch.caste = caste;
          }
          if (gotra) {
            locationMatch.gotra = gotra;
          }

          query["coordinatorProfile.serviceableLocations"] = { $elemMatch: locationMatch };
        }

        if (typeof autoAssignmentEnabled === "boolean") {
          query["coordinatorProfile.autoAssignmentEnabled"] = autoAssignmentEnabled;
        }

        if (minimumRating !== undefined) {
          query["coordinatorProfile.averageRating"] = { $gte: minimumRating };
        }

        if (search?.trim()) {
          const escapedSearch = escapeRegex(search.trim());

          query.$or = [
            { fullName: { $regex: escapedSearch, $options: "i" } },
            { email: { $regex: escapedSearch, $options: "i" } },
            { phoneNumber: { $regex: escapedSearch, $options: "i" } },
            { userReference: { $regex: escapedSearch, $options: "i" } },
          ];
        }

        const sortFieldMap: Record<string, string> = {
          createdAt: "createdAt",
          fullName: "fullName",
          averageRating: "coordinatorProfile.averageRating",
          totalCompletedBookings: "coordinatorProfile.totalCompletedBookings",
          acceptanceRate: "coordinatorProfile.acceptanceRate",
        };

        const selectedSortField = sortFieldMap[sortBy] ?? "createdAt";

        const sort: Record<string, 1 | -1> = { [selectedSortField]: sortOrder === "asc" ? 1 : -1 };
        if (selectedSortField !== "createdAt") {
          sort.createdAt = -1;
        }

        const [coordinators, total] = await Promise.all([
          User.find(query)
            .select("-password -otp -otpExpiresAt -resetPasswordToken -resetPasswordExpires")
            .populate("coordinatorProfile.serviceableLocations.locationId")
            .sort(sort)
            .skip(skip)
            .limit(limit)
            .lean(),
          User.countDocuments(query),
        ]);

        return {
          coordinators,
          pagination: {
            total,
            page,
            limit,
            pages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
            hasPreviousPage: page > 1,
          },
        };
      },
    });
  }

  static async createAdmin(params: {
    fullName: string;
    email: string;
    password: string;
    phoneNumber?: string;
  }) {
    const { fullName, email, password, phoneNumber } = params;

    const normalizedEmail = email.trim().toLowerCase();

    const existingAdmin = await User.findOne({
      role: Role.ADMIN,
      $or: [{ email: normalizedEmail }, ...(phoneNumber ? [{ phoneNumber }] : [])],
    }).lean();

    if (existingAdmin) {
      throw new Error("Admin account with this email or phone number already exists");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const counter = await Counter.findOneAndUpdate(
      { id: "userId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );

    if (!counter) {
      throw new Error("Unable to generate user reference");
    }

    const userReference = `GX-${counter.seq.toString().padStart(4, "0")}`;

    const admin = await User.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      ...(phoneNumber && { phoneNumber }),
      password: hashedPassword,
      role: Role.ADMIN,
      // No access until RBAC roles are assigned
      rbacRoles: [],
      // Admin is created directly by another admin,
      // therefore public registration flow is skipped.
      isOtpVerified: true,
      isComplete: true,
      isActive: true,
      userReference,
      referralCode: `REF-${generateUniqueCode()}`,
    });

    const adminObject = admin.toObject();
    delete adminObject.password;

    await RedisCacheService.deleteByPattern(CacheKeys.userListPattern());
    await AccountEmailService.notify(
      admin._id.toString(),
      Role.ADMIN,
      "AUTH_ADMIN_CREATED",
      admin._id.toString(),
      Boolean(admin.email),
    );
    return adminObject;
  }

  static async exportUsersToCsv(userIds: string[], authorizedRoles: Role[]) {
    const uniqueUserIds = [...new Set(userIds)];
    const users = await User.find({
      _id: {
        $in: uniqueUserIds,
      },
      role: {
        $in: authorizedRoles.filter((role) => role === Role.USER || role === Role.COORDINATOR),
      },
    })
      .select(
        [
          "userReference",
          "fullName",
          "email",
          "phoneNumber",
          "role",
          "isActive",
          "isComplete",
          "isOtpVerified",
          "isDocumentVerified",
          "isBankDocumentVerified",
          "documentVerification.status",
          "bankDocumentVerification.status",
          "coordinatorProfile.approvalStatus",
          "coordinatorProfile.availabilityStatus",
          "coordinatorProfile.averageRating",
          "coordinatorProfile.totalCompletedBookings",
          "createdAt",
        ].join(" "),
      )
      .lean();

    if (users.length === 0) {
      throw new Error("No users found for export");
    }

    if (users.length !== uniqueUserIds.length) {
      throw new Error("One or more users were not found or cannot be exported");
    }

    const headers = [
      "User Reference",
      "Full Name",
      "Email",
      "Phone Number",
      "Role",
      "Active",
      "Profile Complete",
      "OTP Verified",
      "Document Verified",
      "Bank Verified",
      "Document Status",
      "Bank Status",
      "Coordinator Approval",
      "Coordinator Availability",
      "Average Rating",
      "Completed Bookings",
      "Created At",
    ];

    const rows = users.map((user) => [
      user.userReference,
      user.fullName,
      user.email,
      user.phoneNumber,
      user.role,
      user.isActive,
      user.isComplete,
      user.isOtpVerified,
      user.isDocumentVerified,
      user.isBankDocumentVerified,
      user.documentVerification?.status,
      user.bankDocumentVerification?.status,
      user.coordinatorProfile?.approvalStatus,
      user.coordinatorProfile?.availabilityStatus,
      user.coordinatorProfile?.averageRating,
      user.coordinatorProfile?.totalCompletedBookings,
      user.createdAt ? new Date(user.createdAt).toISOString() : "",
    ]);

    const csv = [
      headers.map(escapeCsv).join(","),
      ...rows.map((row) => row.map(escapeCsv).join(",")),
    ].join("\n");
    return { csv, total: users.length };
  }

  static async exportAdminUsersToCsv(
    userIds: string[],
    columns: AdminUserExportColumn[] = [...ADMIN_USER_EXPORT_COLUMNS],
  ): Promise<{
    csv: string;
    total: number;
  }> {
    if (!Array.isArray(userIds) || userIds.length === 0 || userIds.length > 1000) {
      throw new HttpError(400, "Between 1 and 1000 user IDs are required");
    }

    if (userIds.some((id) => typeof id !== "string" || !/^[a-fA-F0-9]{24}$/.test(id))) {
      throw new HttpError(400, "Invalid administrator ID");
    }

    if (
      !Array.isArray(columns) ||
      columns.length === 0 ||
      columns.length > ADMIN_USER_EXPORT_COLUMNS.length ||
      columns.some((column) => !ADMIN_USER_EXPORT_COLUMNS.includes(column))
    ) {
      throw new HttpError(400, "Invalid export columns");
    }

    const uniqueUserIds = [...new Set(userIds.map((id) => id.toLowerCase()))];

    const uniqueColumns = [...new Set(columns)];

    // Mandatory ADMIN scope.
    const admins = await User.find({
      _id: {
        $in: uniqueUserIds.map((id) => new mongoose.Types.ObjectId(id)),
      },
      role: Role.ADMIN,
    })
      .select("_id fullName email phoneNumber rbacRoles isActive createdAt")
      .lean();

    // Reject missing or non-admin records.
    if (admins.length !== uniqueUserIds.length) {
      throw new HttpError(404, "One or more administrators are unavailable for export");
    }

    // Resolve role names only when required.
    const roleIds = [
      ...new Set(admins.flatMap((admin) => (admin.rbacRoles || []).map((id) => id.toString()))),
    ];

    const roles =
      uniqueColumns.includes("rbacRoles") && roleIds.length > 0
        ? await RbacRole.find({
            _id: {
              $in: roleIds,
            },
          })
            .select("_id name isActive")
            .lean()
        : [];

    const roleMap = new Map(roles.map((role) => [role._id.toString(), role]));

    const adminMap = new Map(admins.map((admin) => [admin._id.toString(), admin]));

    const formatDate = (value: Date | string | undefined): string => {
      if (!value) {
        return "—";
      }

      const date = new Date(value);

      if (Number.isNaN(date.getTime())) {
        return "—";
      }

      return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      });
    };

    // Preserve the frontend's selected record order.
    const rows = uniqueUserIds.map((userId) => {
      const admin = adminMap.get(userId)!;

      const roleNames = (admin.rbacRoles || [])
        .map((roleId) => {
          const id = roleId.toString();

          const role = roleMap.get(id);

          if (!role) {
            return id;
          }

          return role.isActive === false ? `${role.name} (Inactive)` : role.name;
        })
        .join("; ");

      const row: Record<AdminUserExportColumn, string> = {
        fullName: admin.fullName || "",

        email: admin.email || "",

        phoneNumber: admin.phoneNumber || "",

        rbacRoles: roleNames || "Not Assigned",

        isActive:
          admin.isActive === true ? "Active" : admin.isActive === false ? "Inactive" : "Unknown",

        createdAt: formatDate(admin.createdAt),
      };

      return uniqueColumns.map((column) => escapeCsv(row[column])).join(",");
    });

    const csv = [uniqueColumns.map(escapeCsv).join(","), ...rows].join("\r\n");

    return {
      csv,
      total: admins.length,
    };
  }

  static async updateCoordinatorUnavailableDates(
    coordinatorId: string,
    unavailableDates: string[],
  ) {
    const coordinator = await User.findOne({
      _id: coordinatorId,
      role: Role.COORDINATOR,
    });
    if (!coordinator) {
      throw new Error("Coordinator not found");
    }

    if (!coordinator.coordinatorProfile) {
      throw new Error("Coordinator profile has not been created");
    }

    if (coordinator.coordinatorProfile.approvalStatus !== ApprovalStatus.APPROVED) {
      throw new Error("Coordinator must be approved before updating unavailable dates");
    }

    if (!Array.isArray(unavailableDates)) {
      throw new Error("UnavailableDates must be an array");
    }

    // Normalize all dates to UTC of day.
    const normalizeDates = unavailableDates.map((dateString) => {
      const date = new Date(`${dateString}T00:00:00.000Z`);

      if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid unavailable date: ${dateString}`);
      }

      if (date.toISOString().slice(0, 10) !== dateString) {
        throw new Error(`Invalid unavailable date: ${dateString}`);
      }

      return date;
    });

    // Extra protection against duplicates
    const uniquedates = new Map<string, Date>();
    for (const date of normalizeDates) {
      uniquedates.set(date.toISOString().slice(0, 10), date);
    }

    const leaveDates = Array.from(uniquedates.values()).sort((a, b) => a.getTime() - b.getTime());
    // Do not silently abandon an already accepted booking when setting leave.
    if (leaveDates.length) {
      const conflict = await Booking.findOne({
        isDeleted: false,
        "assignment.assignedCoordinatorId": coordinator._id,
        status: { $in: ["ASSIGNED", "IN_PROGRESS"] },
        $or: leaveDates.map((date) => ({ scheduledAt: bookingRangeForLeaveLabel(date) })),
      })
        .select("bookingReference")
        .lean();
      if (conflict)
        throw new Error(
          `Cannot set leave: booking ${conflict.bookingReference} is already assigned on a selected date. Arrange reassignment first.`,
        );
    }
    coordinator.coordinatorProfile.unavailableDates = leaveDates;
    await coordinator.save();
    await this.invalidateUserCache(coordinatorId);

    return { unavailableDates: coordinator.coordinatorProfile.unavailableDates };
  }
}

export default AuthService;
