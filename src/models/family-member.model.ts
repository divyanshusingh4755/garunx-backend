import { Schema, Types, model, type Document } from "mongoose";

import {
  Caste,
  FamilyMemberSource,
  FamilyRelation,
  Gender,
  Gotra,
  MemberLifeStatus,
} from "../types/enums.js";

export interface IFamilyMember extends Document {
  ownerId: Types.ObjectId;
  linkedUserId?: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId | null;
  source: FamilyMemberSource;
  sourceBookingId?: Types.ObjectId | null;
  sourceBookingReference?: string | null;
  isDeleted: boolean;
  deletedAt?: Date | null;
  deletedBy?: Types.ObjectId | null;
  deletionReason?: string | null;
  fullName: string;
  relation: FamilyRelation;
  gender?: Gender;
  dob?: Date;
  lifeStatus: MemberLifeStatus;
  dateOfDeath?: Date | null;
  fatherId?: Types.ObjectId | null;
  motherId?: Types.ObjectId | null;
  spouseIds: Types.ObjectId[];
  treeOwnerIds?: Types.ObjectId[];
  nativeVillage?: string;
  state?: string;
  district?: string;
  caste?: Caste;
  gotra?: Gotra;
  designatedPandit?: string;
  visitors: string[];
  profileImage?: string | null;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const familyMemberSchema = new Schema<IFamilyMember>(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    linkedUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    source: {
      type: String,
      enum: Object.values(FamilyMemberSource),
      required: true,
    },

    sourceBookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      default: null,
    },

    sourceBookingReference: {
      type: String,
      trim: true,
      default: null,
    },

    isDeleted: {
      type: Boolean,
      default: false,
      required: true,
    },

    deletedAt: {
      type: Date,
      default: null,
    },

    deletedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    deletionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },

    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },

    relation: {
      type: String,
      enum: Object.values(FamilyRelation),
      required: true,
    },

    gender: {
      type: String,
      enum: Object.values(Gender),
    },

    dob: {
      type: Date,
    },

    lifeStatus: {
      type: String,
      enum: Object.values(MemberLifeStatus),
      default: MemberLifeStatus.ALIVE,
      required: true,
    },

    dateOfDeath: {
      type: Date,
      default: null,
    },

    fatherId: {
      type: Schema.Types.ObjectId,
      ref: "FamilyMember",
      default: null,
    },

    motherId: {
      type: Schema.Types.ObjectId,
      ref: "FamilyMember",
      default: null,
    },

    spouseIds: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: "FamilyMember",
        },
      ],
      default: [],
      validate: {
        validator: (spouseIds: Types.ObjectId[]): boolean => {
          const uniqueIds = new Set(spouseIds.map((id) => id.toString()));
          return uniqueIds.size === spouseIds.length;
        },
        message: "Duplicate spouse IDs are not allowed",
      },
    },

    treeOwnerIds: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: "User",
        },
      ],
      default: [],
    },

    nativeVillage: {
      type: String,
      trim: true,
      maxlength: 120,
    },

    state: {
      type: String,
      trim: true,
      maxlength: 120,
    },

    district: {
      type: String,
      trim: true,
      maxlength: 120,
    },

    caste: {
      type: String,
      enum: Object.values(Caste),
    },

    gotra: {
      type: String,
      enum: Object.values(Gotra),
    },

    designatedPandit: {
      type: String,
      trim: true,
      maxlength: 120,
    },

    visitors: {
      type: [
        {
          type: String,
          trim: true,
          maxlength: 120,
        },
      ],
      default: [],
    },

    profileImage: {
      type: String,
      default: null,
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  },
);

familyMemberSchema.pre("validate", function (): void {
  if (this.source === FamilyMemberSource.COORDINATOR_BOOKING && !this.sourceBookingId) {
    throw new Error("Booking ID is required when a family member is added by a coordinator");
  }

  if (
    this.source !== FamilyMemberSource.COORDINATOR_BOOKING &&
    (this.sourceBookingId || this.sourceBookingReference)
  ) {
    throw new Error("Booking information can only be provided for coordinator booking source");
  }

  if (this.lifeStatus === MemberLifeStatus.ALIVE && this.dateOfDeath) {
    throw new Error("Date of death cannot be provided for an alive family member");
  }

  if (this.lifeStatus !== MemberLifeStatus.ALIVE && !this.dateOfDeath) {
    throw new Error("Date of death is required for a deceased family member");
  }

  if (this.dob && this.dateOfDeath && this.dateOfDeath < this.dob) {
    throw new Error("Date of death cannot be earlier than date of birth");
  }

  if (this.dob && this.dob.getTime() > Date.now()) {
    throw new Error("Date of birth cannot be in the future");
  }

  if (this.fatherId && this.motherId && this.fatherId.equals(this.motherId)) {
    throw new Error("Father and mother cannot be the same family member");
  }

  if (this._id && this.fatherId?.equals(this._id)) {
    throw new Error("A family member cannot be their own father");
  }

  if (this._id && this.motherId?.equals(this._id)) {
    throw new Error("A family member cannot be their own mother");
  }

  if (this._id && this.spouseIds.some((spouseId) => spouseId.equals(this._id))) {
    throw new Error("A family member cannot be their own spouse");
  }

  if (this.isDeleted && (!this.deletedAt || !this.deletedBy)) {
    throw new Error("Deleted family members require deletedAt and deletedBy");
  }

  if (!this.isDeleted && (this.deletedAt || this.deletedBy || this.deletionReason)) {
    throw new Error("Deletion fields cannot be set when family member is not deleted");
  }
});

familyMemberSchema.index({ treeOwnerIds: 1, isDeleted: 1 });
familyMemberSchema.index({ ownerId: 1, isDeleted: 1, fatherId: 1 });
familyMemberSchema.index({ ownerId: 1, isDeleted: 1, motherId: 1 });
familyMemberSchema.index({ ownerId: 1, isDeleted: 1, spouseIds: 1 });
familyMemberSchema.index({ ownerId: 1, isDeleted: 1, fullName: 1 });
familyMemberSchema.index({ ownerId: 1, isDeleted: 1, createdAt: -1 });
familyMemberSchema.index({ sourceBookingId: 1, isDeleted: 1 });
familyMemberSchema.index(
  { ownerId: 1, relation: 1 },
  {
    unique: true,
    partialFilterExpression: { relation: FamilyRelation.SELF, isDeleted: false },
    name: "unique_active_self_per_owner",
  },
);
familyMemberSchema.index(
  { linkedUserId: 1 },
  {
    unique: true,
    partialFilterExpression: { linkedUserId: { $type: "objectId" } },
    name: "unique_linked_user_per_family_member",
  },
);

export const FamilyMember = model<IFamilyMember>("FamilyMember", familyMemberSchema);
