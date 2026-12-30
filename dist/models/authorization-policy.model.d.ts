import { Schema } from "mongoose";
export declare const AuthorizationPolicy: import("mongoose").Model<
  {
    isActive: boolean;
    capability: string;
    requiredPermissions: string[];
    matchType: "ANY" | "ALL";
    updatedBy: import("mongoose").Types.ObjectId;
  } & import("mongoose").DefaultTimestampProps,
  {},
  {},
  {
    id: string;
  },
  import("mongoose").Document<
    unknown,
    {},
    {
      isActive: boolean;
      capability: string;
      requiredPermissions: string[];
      matchType: "ANY" | "ALL";
      updatedBy: import("mongoose").Types.ObjectId;
    } & import("mongoose").DefaultTimestampProps,
    {
      id: string;
    },
    {
      timestamps: true;
    }
  > &
    Omit<
      {
        isActive: boolean;
        capability: string;
        requiredPermissions: string[];
        matchType: "ANY" | "ALL";
        updatedBy: import("mongoose").Types.ObjectId;
      } & import("mongoose").DefaultTimestampProps & {
          _id: import("mongoose").Types.ObjectId;
        } & {
          __v: number;
        },
      "id"
    > & {
      id: string;
    },
  Schema<
    any,
    import("mongoose").Model<any, any, any, any, any, any, any>,
    {},
    {},
    {},
    {},
    {
      timestamps: true;
    },
    {
      isActive: boolean;
      capability: string;
      requiredPermissions: string[];
      matchType: "ANY" | "ALL";
      updatedBy: import("mongoose").Types.ObjectId;
    } & import("mongoose").DefaultTimestampProps,
    import("mongoose").Document<
      unknown,
      {},
      {
        isActive: boolean;
        capability: string;
        requiredPermissions: string[];
        matchType: "ANY" | "ALL";
        updatedBy: import("mongoose").Types.ObjectId;
      } & import("mongoose").DefaultTimestampProps,
      {
        id: string;
      },
      Omit<import("mongoose").DefaultSchemaOptions, "timestamps"> & {
        timestamps: true;
      }
    > &
      Omit<
        {
          isActive: boolean;
          capability: string;
          requiredPermissions: string[];
          matchType: "ANY" | "ALL";
          updatedBy: import("mongoose").Types.ObjectId;
        } & import("mongoose").DefaultTimestampProps & {
            _id: import("mongoose").Types.ObjectId;
          } & {
            __v: number;
          },
        "id"
      > & {
        id: string;
      },
    unknown,
    {
      isActive: boolean;
      capability: string;
      requiredPermissions: string[];
      matchType: "ANY" | "ALL";
      updatedBy: import("mongoose").Types.ObjectId;
      createdAt: NativeDate;
      updatedAt: NativeDate;
    } & {
      _id: import("mongoose").Types.ObjectId;
    } & {
      __v: number;
    }
  >,
  {
    isActive: boolean;
    capability: string;
    requiredPermissions: string[];
    matchType: "ANY" | "ALL";
    updatedBy: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
    updatedAt: NativeDate;
  } & {
    _id: import("mongoose").Types.ObjectId;
  } & {
    __v: number;
  }
>;
//# sourceMappingURL=authorization-policy.model.d.ts.map
