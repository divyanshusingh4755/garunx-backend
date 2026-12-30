import { Types } from "mongoose";
interface UpdateFamilyResearchConfigParams {
  pricePerMember: number;
  isActive: boolean;
  updatedBy: string;
}
export declare class FamilyResearchConfigService {
  static getPricing(): Promise<
    | {
        pricePerMember: null;
        currency: string;
        isActive: boolean;
      }
    | {
        pricePerMember: number;
        currency: "INR";
        isActive: boolean;
      }
  >;
  static getAdminConfig(): Promise<
    | (import("../models/family-research-config.model.js").IFamilyResearchConfig &
        Required<{
          _id: Types.ObjectId;
        }> & {
          __v: number;
        })
    | {
        key: string;
        pricePerMember: null;
        currency: string;
        isActive: boolean;
        updatedBy: null;
        createdAt: null;
        updatedAt: null;
      }
  >;
  static updateConfig(params: UpdateFamilyResearchConfigParams): Promise<
    import("../models/family-research-config.model.js").IFamilyResearchConfig &
      Required<{
        _id: Types.ObjectId;
      }> & {
        __v: number;
      }
  >;
  static getActivePricing(): Promise<{
    amount: number;
    currency: "INR";
  }>;
}
export {};
//# sourceMappingURL=family-research-config.service.d.ts.map
