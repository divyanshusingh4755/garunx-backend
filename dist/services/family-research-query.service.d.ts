import { Types } from "mongoose";
import {
  type FamilyResearchRequestStatus,
  type FamilyResearchPaymentStatus,
} from "../models/family-research-request.model.js";
export interface FamilyResearchQueryParams {
  page?: number;
  limit?: number;
  status?: FamilyResearchRequestStatus | "ALL";
  paymentStatus?: FamilyResearchPaymentStatus | "ALL";
  bookingId?: string;
  customerId?: string;
  treeOwnerId?: string;
  searchTerm?: string;
}
interface ResearchActor {
  actorId: string;
  actorRole: string;
}
export declare class FamilyResearchQueryService {
  private static sanitizeResearchResponse;
  private static populateAuthorizedMembers;
  private static readonly CUSTOMER_FIELDS;
  private static readonly ADMIN_FIELDS;
  private static toObjectId;
  private static getPagination;
  private static buildFilters;
  private static buildAdminSearchFilter;
  private static buildMySearchFilter;
  private static resolveReadAccess;
  private static listRequests;
  private static findRequest;
  static getMyRequests(
    actor: ResearchActor,
    params: FamilyResearchQueryParams,
  ): Promise<{
    requests: {
      requestId: Types.ObjectId;
      treeOwnerId: Types.ObjectId;
      customerId: Types.ObjectId;
      createdBy: Types.ObjectId;
      bookingId?: Types.ObjectId | null;
      relatedToMemberId: Types.ObjectId;
      relationshipToMember: import("../types/enums.js").FamilyLinkRelation;
      description?: string | null;
      status: FamilyResearchRequestStatus;
      amount: number;
      currency: "INR";
      payment: import("../models/family-research-request.model.js").IFamilyResearchPayment;
      refund?: import("../models/family-research-request.model.js").IFamilyResearchRefund | null;
      resultMemberId?: Types.ObjectId | null;
      adminNotes?: string | null;
      completedBy?: Types.ObjectId | null;
      completedAt?: Date | null;
      cancelledBy?: Types.ObjectId | null;
      cancelledAt?: Date | null;
      cancellationReason?: string | null;
      createdAt: Date;
      updatedAt: Date;
      _id: Types.ObjectId;
      $locals: Record<string, unknown>;
      $op: "save" | "validate" | "remove" | null;
      $where: Record<string, unknown>;
      baseModelName?: string;
      collection: import("mongoose").Collection;
      db: import("mongoose").Connection;
      errors?: import("mongoose").Error.ValidationError;
      isNew: boolean;
      schema: import("mongoose").Schema;
      __v: number;
    }[];
    pagination: {
      currentPage: number;
      totalPages: number;
      totalRequests: number;
      limit: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
  }>;
  static getMyRequestById(
    actor: ResearchActor,
    requestId: string,
  ): Promise<{
    requestId: Types.ObjectId;
    treeOwnerId: Types.ObjectId;
    customerId: Types.ObjectId;
    createdBy: Types.ObjectId;
    bookingId?: Types.ObjectId | null;
    relatedToMemberId: Types.ObjectId;
    relationshipToMember: import("../types/enums.js").FamilyLinkRelation;
    description?: string | null;
    status: FamilyResearchRequestStatus;
    amount: number;
    currency: "INR";
    payment: import("../models/family-research-request.model.js").IFamilyResearchPayment;
    refund?: import("../models/family-research-request.model.js").IFamilyResearchRefund | null;
    resultMemberId?: Types.ObjectId | null;
    adminNotes?: string | null;
    completedBy?: Types.ObjectId | null;
    completedAt?: Date | null;
    cancelledBy?: Types.ObjectId | null;
    cancelledAt?: Date | null;
    cancellationReason?: string | null;
    createdAt: Date;
    updatedAt: Date;
    _id: Types.ObjectId;
    $locals: Record<string, unknown>;
    $op: "save" | "validate" | "remove" | null;
    $where: Record<string, unknown>;
    baseModelName?: string;
    collection: import("mongoose").Collection;
    db: import("mongoose").Connection;
    errors?: import("mongoose").Error.ValidationError;
    isNew: boolean;
    schema: import("mongoose").Schema;
    __v: number;
  }>;
  static getAdminRequests(params: FamilyResearchQueryParams): Promise<{
    requests: {
      requestId: Types.ObjectId;
      treeOwnerId: Types.ObjectId;
      customerId: Types.ObjectId;
      createdBy: Types.ObjectId;
      bookingId?: Types.ObjectId | null;
      relatedToMemberId: Types.ObjectId;
      relationshipToMember: import("../types/enums.js").FamilyLinkRelation;
      description?: string | null;
      status: FamilyResearchRequestStatus;
      amount: number;
      currency: "INR";
      payment: import("../models/family-research-request.model.js").IFamilyResearchPayment;
      refund?: import("../models/family-research-request.model.js").IFamilyResearchRefund | null;
      resultMemberId?: Types.ObjectId | null;
      adminNotes?: string | null;
      completedBy?: Types.ObjectId | null;
      completedAt?: Date | null;
      cancelledBy?: Types.ObjectId | null;
      cancelledAt?: Date | null;
      cancellationReason?: string | null;
      createdAt: Date;
      updatedAt: Date;
      _id: Types.ObjectId;
      $locals: Record<string, unknown>;
      $op: "save" | "validate" | "remove" | null;
      $where: Record<string, unknown>;
      baseModelName?: string;
      collection: import("mongoose").Collection;
      db: import("mongoose").Connection;
      errors?: import("mongoose").Error.ValidationError;
      isNew: boolean;
      schema: import("mongoose").Schema;
      __v: number;
    }[];
    pagination: {
      currentPage: number;
      totalPages: number;
      totalRequests: number;
      limit: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
  }>;
  static getAdminRequestById(requestId: string): Promise<{
    requestId: Types.ObjectId;
    treeOwnerId: Types.ObjectId;
    customerId: Types.ObjectId;
    createdBy: Types.ObjectId;
    bookingId?: Types.ObjectId | null;
    relatedToMemberId: Types.ObjectId;
    relationshipToMember: import("../types/enums.js").FamilyLinkRelation;
    description?: string | null;
    status: FamilyResearchRequestStatus;
    amount: number;
    currency: "INR";
    payment: import("../models/family-research-request.model.js").IFamilyResearchPayment;
    refund?: import("../models/family-research-request.model.js").IFamilyResearchRefund | null;
    resultMemberId?: Types.ObjectId | null;
    adminNotes?: string | null;
    completedBy?: Types.ObjectId | null;
    completedAt?: Date | null;
    cancelledBy?: Types.ObjectId | null;
    cancelledAt?: Date | null;
    cancellationReason?: string | null;
    createdAt: Date;
    updatedAt: Date;
    _id: Types.ObjectId;
    $locals: Record<string, unknown>;
    $op: "save" | "validate" | "remove" | null;
    $where: Record<string, unknown>;
    baseModelName?: string;
    collection: import("mongoose").Collection;
    db: import("mongoose").Connection;
    errors?: import("mongoose").Error.ValidationError;
    isNew: boolean;
    schema: import("mongoose").Schema;
    __v: number;
  }>;
}
export {};
//# sourceMappingURL=family-research-query.service.d.ts.map
