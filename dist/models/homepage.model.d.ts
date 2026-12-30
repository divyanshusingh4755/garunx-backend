import type { HomepageContent } from "../config/homepage-content.js";
interface HomepageDocument {
    _id: string;
    content: HomepageContent;
    updatedBy: string;
    revision?: number;
    updatedAt?: Date;
}
export declare const Homepage: import("mongoose").Model<HomepageDocument, {}, {}, {}, import("mongoose").Document<unknown, {}, HomepageDocument, {}, import("mongoose").DefaultSchemaOptions> & HomepageDocument & Required<{
    _id: string;
}> & {
    __v: number;
} & {
    id: string;
}, any, HomepageDocument>;
export declare const HOMEPAGE_ENQUIRY_STATUSES: readonly ["PENDING", "ONGOING", "RESOLVED", "REJECTED"];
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
export declare const HomepageEnquiry: import("mongoose").Model<HomepageEnquiryDocument, {}, {}, {}, import("mongoose").Document<unknown, {}, HomepageEnquiryDocument, {}, import("mongoose").DefaultSchemaOptions> & HomepageEnquiryDocument & {
    _id: import("mongoose").Types.ObjectId;
} & {
    __v: number;
} & {
    id: string;
}, any, HomepageEnquiryDocument>;
export {};
//# sourceMappingURL=homepage.model.d.ts.map