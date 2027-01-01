import { Types } from "mongoose";
export type ContactType = "EMAIL" | "PHONE";
export interface IContactVerification {
    _id: Types.ObjectId;
    requestId: string;
    type: ContactType;
    target: string;
    snapshot: string;
    targetDigest: string;
    proofType: ContactType | "PASSWORD";
    proofTarget?: string;
    proofDigest?: string;
    status: "DELIVERING" | "PENDING" | "FAILED" | "CONSUMED";
    attempts: number;
    issuedAt: Date;
    expiresAt: Date;
    testMode: boolean;
}
export declare const ContactVerification: import("mongoose").Model<IContactVerification, {}, {}, {}, import("mongoose").Document<unknown, {}, IContactVerification, {}, import("mongoose").DefaultSchemaOptions> & IContactVerification & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
} & {
    id: string;
}, any, IContactVerification>;
//# sourceMappingURL=contact-verification.model.d.ts.map