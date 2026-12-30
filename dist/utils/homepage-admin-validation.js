import { defaultHomepage } from "../config/homepage-content.js";
import { HOMEPAGE_ENQUIRY_STATUSES } from "../models/homepage.model.js";
export const homepageSections = Object.keys(defaultHomepage);
export const isHomepageSection = (value) => typeof value === "string" && Object.prototype.hasOwnProperty.call(defaultHomepage, value);
export const isHomepageRevision = (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;
export const isEnquiryStatus = (value) => typeof value === "string" && HOMEPAGE_ENQUIRY_STATUSES.some(status => status === value);
export const escapeHomepageSearch = (value) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
//# sourceMappingURL=homepage-admin-validation.js.map