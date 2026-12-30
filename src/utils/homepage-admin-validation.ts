import { defaultHomepage, type HomepageContent } from "../config/homepage-content.js";
import { HOMEPAGE_ENQUIRY_STATUSES, type HomepageEnquiryStatus } from "../models/homepage.model.js";

export const homepageSections = Object.keys(defaultHomepage) as (keyof HomepageContent)[];
export const isHomepageSection = (value: unknown): value is keyof HomepageContent =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(defaultHomepage, value);

export const isHomepageRevision = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;

export const isEnquiryStatus = (value: unknown): value is HomepageEnquiryStatus =>
  typeof value === "string" && HOMEPAGE_ENQUIRY_STATUSES.some(status => status === value);

export const escapeHomepageSearch = (value: string): RegExp =>
  new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
