import multer from "multer";
import { HttpError } from "../utils/httpError.js";
// Keep bytes in memory until the controller verifies the file signature.
// Do not use multer-s3 here: its streaming storage writes before validation.
const accepted = new Set(["image/jpeg", "image/png", "image/webp"]);
export const homepageImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
    fileFilter: (_req, file, cb) => {
        if (!accepted.has(file.mimetype))
            return cb(new HttpError(400, "Only JPEG, PNG and WebP images are allowed"));
        cb(null, true);
    },
});
//# sourceMappingURL=homepageImageUpload.js.map