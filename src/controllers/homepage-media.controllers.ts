import type { Request, Response, NextFunction } from "express";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { s3 } from "../config/s3.js";

const signatures = {
  "image/jpeg": (b: Buffer) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b: Buffer) =>
    b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  "image/webp": (b: Buffer) =>
    b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
} as const;
const extensions: Record<keyof typeof signatures, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export async function uploadHomepageMedia(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const file = req.file;
    const mime = file?.mimetype as keyof typeof signatures | undefined;
    if (!file?.buffer || !mime || !signatures[mime]?.(file.buffer)) {
      res.status(400).json({ success: false, message: "Invalid image signature" });
      return;
    }
    const bucket = process.env.AWS_S3_BUCKET;
    const region = process.env.AWS_REGION;
    if (!bucket || !region) throw new Error("S3 bucket/region not configured");
    const key = `homepage/${randomUUID()}${extensions[mime]}`;
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: file.buffer,
        ContentType: mime,
      }),
    );
    // Uses the same public S3 bucket convention as existing image uploads.
    // If the bucket is private, use the project's CDN or signed delivery URL instead.
    const url = `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
    res.status(201).json({ success: true, url });
  } catch (error) {
    next(error);
  }
}
