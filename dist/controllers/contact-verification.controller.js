import { ContactVerificationService } from "../services/contact-verification.service.js";
import { HttpError } from "../utils/httpError.js";
function handleError(res, error) {
    if (error instanceof HttpError)
        return res.status(error.statusCode).json({ success: false, message: error.message });
    // Never echo driver errors, credentials or provider response contents.
    console.error("[CONTACT VERIFICATION] Operation failed");
    return res
        .status(503)
        .json({ success: false, message: "Contact verification temporarily unavailable" });
}
export async function sendContactOtp(req, res) {
    res.setHeader("Cache-Control", "no-store");
    try {
        if (!req.user)
            throw new HttpError(401, "Authentication required");
        const data = await ContactVerificationService.send(req.user, req.body);
        return res
            .status(200)
            .json({ success: true, message: "Contact verification code requested", data });
    }
    catch (error) {
        return handleError(res, error);
    }
}
export async function resendContactOtp(req, res) {
    res.setHeader("Cache-Control", "no-store");
    try {
        if (!req.user)
            throw new HttpError(401, "Authentication required");
        const data = await ContactVerificationService.resend(req.user, req.body.requestId);
        return res
            .status(200)
            .json({ success: true, message: "Contact verification code requested", data });
    }
    catch (error) {
        return handleError(res, error);
    }
}
export async function verifyContactOtp(req, res) {
    res.setHeader("Cache-Control", "no-store");
    try {
        if (!req.user)
            throw new HttpError(401, "Authentication required");
        const data = await ContactVerificationService.verify(req.user, req.body.requestId, req.body.otp, req.body.currentContactOtp);
        return res.status(200).json({ success: true, message: "Contact verified successfully", data });
    }
    catch (error) {
        return handleError(res, error);
    }
}
//# sourceMappingURL=contact-verification.controller.js.map