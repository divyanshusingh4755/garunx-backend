import { Schema, model } from "mongoose";
import type { HomepageContent } from "../config/homepage-content.js";

interface HomepageDocument {
  _id: string;
  content: HomepageContent;
  updatedBy: string;
  revision?: number;
  updatedAt?: Date;
}
const homepageSchema = new Schema<HomepageDocument>(
  {
    _id: { type: String, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: String, required: true },
    revision: { type: Number, default: 0, min: 0, max: Number.MAX_SAFE_INTEGER },
  },
  { timestamps: true },
);
export const Homepage = model<HomepageDocument>("Homepage", homepageSchema);

export const HOMEPAGE_ENQUIRY_STATUSES = ["PENDING", "ONGOING", "RESOLVED", "REJECTED"] as const;
export type HomepageEnquiryStatus = (typeof HOMEPAGE_ENQUIRY_STATUSES)[number];

export interface HomepageEnquiryDocument {
  name: string;
  phone: string;
  firstName?: string;
  lastName?: string;
  email: string;
  details: string;
  status?: HomepageEnquiryStatus;
  statusNote?: string;
  statusUpdatedAt?: Date;
  statusUpdatedBy?: string;
}
const enquirySchema = new Schema<HomepageEnquiryDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true, maxlength: 25, default: "" },
    firstName: { type: String, trim: true, maxlength: 50 },
    lastName: { type: String, trim: true, maxlength: 49 },
    email: { type: String, trim: true, maxlength: 254, default: "" },
    details: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: HOMEPAGE_ENQUIRY_STATUSES, default: "PENDING", required: true },
    statusNote: { type: String, trim: true, maxlength: 1000, default: "" },
    statusUpdatedAt: { type: Date },
    statusUpdatedBy: { type: String },
  },
  { timestamps: true },
);
enquirySchema.index({ createdAt: -1, _id: -1 });
enquirySchema.index({ status: 1, createdAt: -1, _id: -1 });
export const HomepageEnquiry = model<HomepageEnquiryDocument>("HomepageEnquiry", enquirySchema);
