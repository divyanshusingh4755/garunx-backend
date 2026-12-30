import { type Document, type Types } from "mongoose";
export interface IFamilyResearchConfig extends Document {
  key: "DEFAULT";
  pricePerMember: number;
  currency: "INR";
  isActive: boolean;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export declare const FamilyResearchConfig: import("mongoose").Model<
  IFamilyResearchConfig,
  {},
  {},
  {},
  Document<unknown, {}, IFamilyResearchConfig, {}, import("mongoose").DefaultSchemaOptions> &
    IFamilyResearchConfig &
    Required<{
      _id: Types.ObjectId;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  any,
  IFamilyResearchConfig
>;
//# sourceMappingURL=family-research-config.model.d.ts.map
