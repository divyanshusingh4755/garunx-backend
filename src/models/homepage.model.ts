import { Schema, model } from "mongoose";
import type { HomepageContent } from "../config/homepage-content.js";

interface HomepageDocument {
  _id: string;
  content: HomepageContent;
  updatedBy: string;
}
const homepageSchema = new Schema<HomepageDocument>(
  {
    _id: { type: String, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    updatedBy: { type: String, required: true },
  },
  { timestamps: true },
);
export const Homepage = model<HomepageDocument>("Homepage", homepageSchema);

interface HomepageEnquiryDocument {
  name: string;
  phone: string;
  firstName?: string;
  lastName?: string;
  email: string;
  details: string;
}
const enquirySchema = new Schema<HomepageEnquiryDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true, maxlength: 25, default: "" },
    firstName: { type: String, trim: true, maxlength: 50 },
    lastName: { type: String, trim: true, maxlength: 49 },
    email: { type: String, trim: true, maxlength: 254, default: "" },
    details: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);
enquirySchema.index({ createdAt: -1, _id: -1 });
export const HomepageEnquiry = model<HomepageEnquiryDocument>("HomepageEnquiry", enquirySchema);
