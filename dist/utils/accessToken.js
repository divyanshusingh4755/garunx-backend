import { User } from "../models/user.model.js";
import { Session } from "../models/session.model.js";
import jwt, {} from "jsonwebtoken";
import { Role } from "../types/rbac.js";
const roleValues = new Set(Object.values(Role));
const isAccessTokenPayload = (value) => {
    if (typeof value === "string") {
        return false;
    }
    return (typeof value.userId === "string" &&
        /^[a-fA-F0-9]{24}$/.test(value.userId) &&
        typeof value.exp === "number" &&
        (value.familyId === undefined ||
            (typeof value.familyId === "string" && value.familyId.length > 0)) &&
        typeof value.role === "string" &&
        roleValues.has(value.role));
};
export const getAccessSecret = () => {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) {
        throw new Error("JWT_ACCESS_SECRET is not configured");
    }
    return secret;
};
export const verifyAccessToken = (token) => {
    const secret = getAccessSecret();
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
    return isAccessTokenPayload(decoded) ? decoded : null;
};
// Legacy tokens remain valid until their original expiration, subject to live account checks.
export async function hasLiveAccess(payload) {
    const user = await User.exists({ _id: payload.userId, role: payload.role, isActive: true });
    if (!user)
        return false;
    if (!payload.familyId)
        return true;
    return Boolean(await Session.exists({
        userId: payload.userId,
        familyId: payload.familyId,
        expiresAt: { $gt: new Date() },
    }));
}
//# sourceMappingURL=accessToken.js.map