import { OAuth2Client } from "google-auth-library";
export class SocialAuthError extends Error {
    statusCode;
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
    }
}
const client = new OAuth2Client();
export async function verifyGoogleIdentity(idToken) {
    const audiences = (process.env.GOOGLE_OAUTH_CLIENT_IDS ?? "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    if (!audiences.length)
        throw new SocialAuthError("Google sign-in is not configured.", 503);
    const ticket = await client.verifyIdToken({ idToken, audience: audiences }).catch(() => {
        throw new SocialAuthError("Invalid or expired Google ID token.", 401);
    });
    const p = ticket.getPayload();
    if (!p?.sub || !p.email || p.email_verified !== true)
        throw new SocialAuthError("Google account email is not verified.", 401);
    const email = p.email.trim().toLowerCase();
    // Google is authoritative for Gmail and managed Workspace addresses only.
    if (!email.endsWith("@gmail.com") && !p.hd)
        throw new SocialAuthError("Use regular registration for this email address.", 403);
    return { subject: p.sub, email };
}
//# sourceMappingURL=googleAuth.js.map