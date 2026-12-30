import { Types } from "mongoose";
import { FamilyRelation, Gender } from "../types/enums.js";
interface CompleteFamilyResearchParams {
  requestId: string;
  adminId: string;
  resultMemberId: string;
  adminNotes?: string | null;
}
export declare class FamilyResearchCompletionService {
  private static idsMatch;
  private static validateRelationship;
  static completeRequest(params: CompleteFamilyResearchParams): Promise<
    | {
        requestId: Types.ObjectId;
        status: "COMPLETED";
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        resultMemberId: Types.ObjectId | null | undefined;
        completedBy: Types.ObjectId | null | undefined;
        completedAt: Date | null | undefined;
        alreadyCompleted: boolean;
        treeOwnerId?: never;
        customerId?: never;
        resultMember?: never;
      }
    | {
        requestId: Types.ObjectId;
        treeOwnerId: Types.ObjectId;
        customerId: Types.ObjectId;
        status: import("../models/family-research-request.model.js").FamilyResearchRequestStatus;
        paymentStatus: import("../models/family-research-request.model.js").FamilyResearchPaymentStatus;
        resultMemberId: Types.ObjectId | null | undefined;
        resultMember: {
          _id: Types.ObjectId;
          fullName: string;
          relation:
            | FamilyRelation.FATHER
            | FamilyRelation.MOTHER
            | FamilyRelation.GRANDFATHER
            | FamilyRelation.GRANDMOTHER
            | FamilyRelation.HUSBAND
            | FamilyRelation.WIFE
            | FamilyRelation.SON
            | FamilyRelation.DAUGHTER
            | FamilyRelation.BROTHER
            | FamilyRelation.SISTER
            | FamilyRelation.GRANDSON
            | FamilyRelation.GRANDDAUGHTER
            | FamilyRelation.UNCLE
            | FamilyRelation.AUNT
            | FamilyRelation.NEPHEW
            | FamilyRelation.NIECE
            | FamilyRelation.COUSIN
            | FamilyRelation.FATHER_IN_LAW
            | FamilyRelation.MOTHER_IN_LAW
            | FamilyRelation.BROTHER_IN_LAW
            | FamilyRelation.SISTER_IN_LAW
            | FamilyRelation.SON_IN_LAW
            | FamilyRelation.DAUGHTER_IN_LAW
            | FamilyRelation.GUARDIAN
            | FamilyRelation.OTHER;
          gender: Gender | undefined;
        };
        completedBy: Types.ObjectId | null | undefined;
        completedAt: Date | null | undefined;
        alreadyCompleted: boolean;
      }
  >;
}
export {};
//# sourceMappingURL=family-research-completion.service.d.ts.map
