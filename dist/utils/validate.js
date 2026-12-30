import { validationResult } from "express-validator";
export const validate = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        const firstError = errors.array({ onlyFirstError: true })[0];
        const message = typeof firstError?.msg === "string" ? firstError.msg : "Validation failed";
        // Do not reflect request values: whole-body validation may contain passwords, OTPs or tokens.
        const safeError = firstError
            ? {
                type: firstError.type,
                msg: message,
                ...("path" in firstError && { path: firstError.path, location: firstError.location }),
            }
            : undefined;
        res.status(400).json({
            success: false,
            message,
            ...(safeError ? { error: safeError } : {}),
        });
        return;
    }
    next();
};
//# sourceMappingURL=validate.js.map