import { HttpError } from "../utils/httpError.js";
const extensions = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
};
import { randomUUID } from "node:crypto";
import multer from "multer";
import multerS3 from "multer-s3";
import { s3 } from "../config/s3.js";
const bucket = process.env.AWS_S3_BUCKET;
if (!bucket) {
    throw new Error("AWS_S3_BUCKET is not configured");
}
export const upload = multer({
    storage: multerS3({
        s3,
        bucket,
        contentType: multerS3.AUTO_CONTENT_TYPE,
        key: (_req, file, callback) => {
            const extension = extensions[file.mimetype];
            const fileName = randomUUID();
            callback(null, `uploads/${fileName}${extension}`);
        },
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 5, fields: 10, parts: 15 },
    fileFilter: (_req, file, callback) => {
        if (!Object.prototype.hasOwnProperty.call(extensions, file.mimetype)) {
            callback(new HttpError(400, "Only JPEG, PNG, WebP and PDF files are allowed"));
            return;
        }
        callback(null, true);
    },
});
//# sourceMappingURL=upload.js.map