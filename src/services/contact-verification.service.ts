import mongoose, { type ClientSession, type QueryFilter } from "mongoose";
import bcrypt from "bcrypt";
import { createHash, randomUUID } from "node:crypto";
import { User, type IUser } from "../models/user.model.js";
import {
  ContactVerification,
  type ContactType,
  type IContactVerification,
} from "../models/contact-verification.model.js";
import { Session } from "../models/session.model.js";
import { Role } from "../types/rbac.js";
import { HttpError } from "../utils/httpError.js";
import {
  generateOtp,
  otpDigest,
  OTP_COOLDOWN_MS,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
} from "../utils/emailOtp.js";
import { normalizeIndianPhone, phoneAliases, sendRegistrationSms } from "../utils/sendSms.js";
import { EmailService } from "../utils/sendEmail.js";
import { isOtpTestMode } from "../utils/otpTestMode.js";
import {
  contactVerificationStatus,
  verifiedEmail,
  verifiedPhone,
} from "../utils/verifiedContacts.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";
import { BookingService } from "./booking.service.js";

type Actor = { userId: string; role: Role };
type Input = {
  type: ContactType;
  email?: string;
  phoneNumber?: string;
  currentPassword?: string;
  proofType?: ContactType;
};
type Person = Pick<
  IUser,
  | "_id"
  | "role"
  | "email"
  | "phoneNumber"
  | "isEmailVerified"
  | "verifiedPhoneNumber"
  | "password"
  | "googleSubject"
>;
type Proof = { type: ContactType | "PASSWORD"; target?: string };
const invalid = () =>
  new HttpError(400, "Invalid, exhausted or expired contact verification request");
const eligible = (actor: Actor): QueryFilter<IUser> => ({
  _id: actor.userId,
  role: actor.role,
  isActive: true,
  isComplete: true,
  isOtpVerified: true,
});

function targetFor(input: Input): string {
  if (input.type === "EMAIL" && typeof input.email === "string" && !input.phoneNumber) {
    const value = input.email.trim().toLowerCase();
    if (value.length <= 254 && /^[^\s@<>,;:"\\]+@[^\s@<>,;:"\\]+\.[^\s@<>,;:"\\]+$/.test(value))
      return value;
  }
  if (input.type === "PHONE" && typeof input.phoneNumber === "string" && !input.email) {
    try {
      return normalizeIndianPhone(input.phoneNumber);
    } catch {}
  }
  throw new HttpError(
    400,
    "Provide a valid email or Indian phone number matching the contact type",
  );
}

function snapshot(user: Person): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        String(user._id),
        user.role,
        user.email ?? null,
        user.phoneNumber ?? null,
        user.isEmailVerified ?? null,
        user.verifiedPhoneNumber ?? null,
        user.password ?? null,
        user.googleSubject ?? null,
      ]),
    )
    .digest("hex");
}

function digest(
  actor: Actor,
  requestId: string,
  type: ContactType,
  target: string,
  kind: "target" | "proof",
  code: string,
) {
  // Purpose/actor/request/challenge-specific HMAC; never usable for registration or reset.
  return otpDigest(
    "contact",
    JSON.stringify(["contact-v1", actor.userId, requestId, type, target, kind]),
    actor.role,
    code,
  );
}

function canEchoProof(proof: Proof): boolean {
  if (!isOtpTestMode() || !proof.target) return false;
  const list =
    proof.type === "EMAIL"
      ? [process.env.OTP_TEST_CONTACT_EMAILS, process.env.OTP_TEST_RESET_EMAILS]
          .filter(Boolean)
          .join(",")
      : (process.env.OTP_TEST_CONTACT_PHONES ?? "");
  return list.split(",").some((value) => {
    try {
      return proof.type === "EMAIL"
        ? value.trim().toLowerCase() === proof.target
        : normalizeIndianPhone(value) === proof.target;
    } catch {
      return false;
    }
  });
}

async function userFor(actor: Actor, session?: ClientSession) {
  if (actor.role !== Role.USER && actor.role !== Role.COORDINATOR)
    throw new HttpError(403, "Contact verification is available for users and coordinators");
  const q = User.findOne(eligible(actor)).select(
    "+password email phoneNumber isEmailVerified verifiedPhoneNumber googleSubject role",
  );
  if (session) q.session(session);
  const user = await q.lean();
  if (!user) throw new HttpError(403, "Complete and verify your account first");
  return user;
}

async function assertAvailable(
  actor: Actor,
  type: ContactType,
  target: string,
  session?: ClientSession,
) {
  const q = User.exists({
    _id: { $ne: actor.userId },
    role: actor.role,
    ...(type === "EMAIL" ? { email: target } : { phoneNumber: { $in: phoneAliases(target) } }),
  });
  if (session) q.session(session);
  if (await q) throw new HttpError(409, "Contact is already in use");
}

async function deliver(
  type: ContactType,
  target: string,
  code: string,
  purpose: "target" | "proof",
) {
  if (type === "PHONE") return sendRegistrationSms(target, code);
  const title =
    purpose === "proof" ? "Confirm your GarunX contact change" : "Verify your GarunX email address";
  await EmailService.sendExternalEmail(target, "GarunX – " + title, {
    title,
    code,
    paragraphs: [
      "Use this code only to authorize the requested contact verification in your GarunX account.",
      "This code expires in 15 minutes. Do not share it. If you did not request this, ignore the message.",
    ],
  });
}

async function chooseProof(
  user: Person,
  currentPassword?: string,
  requestedType?: ContactType,
): Promise<Proof> {
  if (currentPassword !== undefined) {
    if (!user.password || !(await bcrypt.compare(currentPassword, user.password)))
      throw new HttpError(401, "Invalid current password");
    return { type: "PASSWORD" };
  }
  const email = verifiedEmail(user);
  const phone = verifiedPhone(user);
  if ((requestedType === "EMAIL" && !email) || (requestedType === "PHONE" && !phone))
    throw new HttpError(409, "The selected current contact is not verified");
  if (requestedType !== "PHONE" && email) return { type: "EMAIL", target: email };
  if (phone) return { type: "PHONE", target: phone };
  throw new HttpError(
    409,
    "Provide your current password or contact support to verify account ownership",
  );
}

async function issue(
  actor: Actor,
  user: Person,
  type: ContactType,
  target: string,
  proof: Proof,
  previous?: string,
) {
  if (
    (type === "EMAIL" && verifiedEmail(user) === target) ||
    (type === "PHONE" && verifiedPhone(user) === target)
  )
    throw new HttpError(409, "This contact is already verified");
  await assertAvailable(actor, type, target);
  const now = new Date();
  const requestId = randomUUID();
  const otp = generateOtp();
  const proofOtp = proof.type === "PASSWORD" ? undefined : generateOtp();
  const testMode = isOtpTestMode();
  const expiresAt = new Date(+now + OTP_TTL_MS);
  const state: IContactVerification = {
    _id: new mongoose.Types.ObjectId(actor.userId),
    requestId,
    type,
    target,
    snapshot: snapshot(user),
    targetDigest: digest(actor, requestId, type, target, "target", otp),
    proofType: proof.type,
    ...(proof.type !== "PASSWORD" && proof.target && proofOtp
      ? {
          proofTarget: proof.target,
          proofDigest: digest(actor, requestId, proof.type, proof.target, "proof", proofOtp),
        }
      : {}),
    status: "DELIVERING",
    issuedAt: now,
    expiresAt,
    attempts: 0,
    testMode,
  };
  // Replacement is atomic, rate-limited even on target/type changes or provider failure.
  try {
    const installed = await ContactVerification.findOneAndUpdate(
      {
        _id: state._id,
        issuedAt: { $lte: new Date(+now - OTP_COOLDOWN_MS) },
        ...(previous
          ? { requestId: previous, status: { $in: ["PENDING", "FAILED"] }, expiresAt: { $gt: now } }
          : {}),
      },
      {
        $set: Object.fromEntries(Object.entries(state).filter(([k]) => k !== "_id")),
        ...(proof.type === "PASSWORD" ? { $unset: { proofTarget: 1, proofDigest: 1 } } : {}),
      },
      { upsert: !previous, new: true, runValidators: true },
    );
    if (!installed)
      throw new HttpError(429, "Please wait 60 seconds or start a new verification request");
  } catch (error: any) {
    if (error?.code === 11000)
      throw new HttpError(429, "Please wait 60 seconds before requesting another code");
    throw error;
  }
  const proofEcho = Boolean(proofOtp && canEchoProof(proof));
  try {
    // Never bypass current-contact proof for non-allowlisted recovery identities.
    if (proofOtp && proof.type !== "PASSWORD" && proof.target && !proofEcho)
      await deliver(proof.type, proof.target, proofOtp, "proof");
    if (!testMode) await deliver(type, target, otp, "target");
  } catch {
    await ContactVerification.updateOne(
      { _id: state._id, requestId, status: "DELIVERING" },
      { $set: { status: "FAILED" }, $unset: { targetDigest: 1, proofDigest: 1 } },
    );
    throw new HttpError(503, "Contact OTP delivery failed. Please retry after 60 seconds");
  }
  const ready = await ContactVerification.updateOne(
    { _id: state._id, requestId, status: "DELIVERING" },
    { $set: { status: "PENDING" } },
  );
  if (ready.matchedCount !== 1)
    throw new HttpError(409, "Verification request changed. Please retry");
  return {
    requestId,
    type,
    expiresAt,
    resendAvailableAt: new Date(+now + OTP_COOLDOWN_MS),
    requiresCurrentContactOtp: proof.type !== "PASSWORD",
    proofType: proof.type,
    delivery: testMode ? "TEST_RESPONSE" : type === "EMAIL" ? "EMAIL" : "SMS",
    ...(testMode ? { otp, otpTestMode: true } : {}),
    ...(proofEcho ? { currentContactOtp: proofOtp } : {}),
  };
}

export class ContactVerificationService {
  static async send(actor: Actor, input: Input) {
    const user = await userFor(actor);
    const target = targetFor(input);
    const proof = await chooseProof(user, input.currentPassword, input.proofType);
    return issue(actor, user, input.type, target, proof);
  }

  static async resend(actor: Actor, requestId: string) {
    const user = await userFor(actor);
    const challenge = await ContactVerification.findOne({
      _id: actor.userId,
      requestId,
      status: { $in: ["PENDING", "FAILED"] },
      expiresAt: { $gt: new Date() },
    }).lean();
    if (
      !challenge ||
      challenge.snapshot !== snapshot(user) ||
      (challenge.testMode && !isOtpTestMode())
    )
      throw invalid();
    return issue(
      actor,
      user,
      challenge.type,
      challenge.target,
      {
        type: challenge.proofType,
        ...(challenge.proofTarget ? { target: challenge.proofTarget } : {}),
      },
      requestId,
    );
  }

  static async verify(actor: Actor, requestId: string, otp: string, currentContactOtp?: string) {
    if (
      !/^\d{6}$/.test(otp) ||
      (currentContactOtp !== undefined && !/^\d{6}$/.test(currentContactOtp))
    )
      throw invalid();
    const session = await mongoose.startSession();
    let result:
      | (ReturnType<typeof contactVerificationStatus> & {
          email?: string;
          phoneNumber?: string;
          requiresLogin: boolean;
        })
      | undefined;
    let incorrect = false;
    try {
      await session.withTransaction(async () => {
        incorrect = false;
        result = undefined;
        const user = await userFor(actor, session);
        const filter: QueryFilter<IContactVerification> = {
          _id: user._id,
          requestId,
          status: "PENDING",
          expiresAt: { $gt: new Date() },
          attempts: { $lt: OTP_MAX_ATTEMPTS },
        };
        const challenge = await ContactVerification.findOne(filter).session(session).lean();
        if (
          !challenge ||
          challenge.snapshot !== snapshot(user) ||
          (challenge.testMode && !isOtpTestMode())
        )
          throw invalid();
        const correctTarget =
          challenge.targetDigest ===
          digest(actor, requestId, challenge.type, challenge.target, "target", otp);
        const correctProof =
          challenge.proofType === "PASSWORD" ||
          Boolean(
            currentContactOtp &&
            challenge.proofTarget &&
            challenge.proofDigest ===
              digest(
                actor,
                requestId,
                challenge.proofType,
                challenge.proofTarget,
                "proof",
                currentContactOtp,
              ),
          );
        if (!correctTarget || !correctProof) {
          await ContactVerification.updateOne(filter, { $inc: { attempts: 1 } }, { session });
          incorrect = true;
          return;
        }
        await assertAvailable(actor, challenge.type, challenge.target, session);
        const current = challenge.type === "EMAIL" ? verifiedEmail(user) : verifiedPhone(user);
        const replacement = Boolean(current && current !== challenge.target);
        const consumed = await ContactVerification.updateOne(
          filter,
          {
            $set: { status: "CONSUMED" },
            $unset: { targetDigest: 1, proofDigest: 1, proofTarget: 1 },
          },
          { session },
        );
        if (consumed.matchedCount !== 1) throw invalid();
        // Both uniqueness (DB index) and the account snapshot are rechecked at commit.
        const updated = await User.findOneAndUpdate(
          {
            ...eligible(actor),
            email: user.email ?? null,
            phoneNumber: user.phoneNumber ?? null,
            isEmailVerified: user.isEmailVerified ?? null,
            verifiedPhoneNumber: user.verifiedPhoneNumber ?? null,
            password: user.password ?? null,
            googleSubject: user.googleSubject ?? null,
          },
          {
            $set: {
              ...(challenge.type === "EMAIL"
                ? { email: challenge.target, isEmailVerified: true }
                : { phoneNumber: challenge.target, verifiedPhoneNumber: challenge.target }),
              isResetVerified: false,
              resetPasswordToken: null,
              resetPasswordExpires: null,
              resetOtpAttempts: 0,
            },
          },
          { session, new: true, runValidators: true },
        );
        if (!updated)
          throw new HttpError(409, "Account details changed. Start a new verification request");
        if (replacement) await Session.deleteMany({ userId: user._id }, { session });
        result = {
          ...(updated.email ? { email: updated.email } : {}),
          ...(updated.phoneNumber ? { phoneNumber: updated.phoneNumber } : {}),
          ...contactVerificationStatus(updated),
          requiresLogin: replacement,
        };
      });
    } catch (error: any) {
      if (error?.code === 11000) throw new HttpError(409, "Contact is already in use");
      throw error;
    } finally {
      await session.endSession();
    }
    if (incorrect || !result) throw invalid();

    // Commit is authoritative; cache failures must not return a false verification failure.
    await Promise.allSettled([
      RedisCacheService.delete(CacheKeys.userDetail(actor.userId)),
      RedisCacheService.delete(CacheKeys.currentUser(actor.userId)),
      RedisCacheService.delete(CacheKeys.coordinatorDetail(actor.userId)),
      RedisCacheService.deleteByPattern(CacheKeys.userListPattern()),
      RedisCacheService.deleteByPattern(CacheKeys.coordinatorListPattern()),
      ...(actor.role === Role.USER
        ? [BookingService.linkBeneficiaryBookingsToUser(actor.userId)]
        : []),
    ]);
    return result;
  }
}
