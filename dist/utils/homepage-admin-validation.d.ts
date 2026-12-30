import { type HomepageContent } from "../config/homepage-content.js";
import { type HomepageEnquiryStatus } from "../models/homepage.model.js";
export declare const homepageSections: (keyof HomepageContent)[];
export declare const isHomepageSection: (value: unknown) => value is keyof HomepageContent;
export declare const isHomepageRevision: (value: unknown) => value is number;
export declare const isEnquiryStatus: (value: unknown) => value is HomepageEnquiryStatus;
export declare const escapeHomepageSearch: (value: string) => RegExp;
//# sourceMappingURL=homepage-admin-validation.d.ts.map