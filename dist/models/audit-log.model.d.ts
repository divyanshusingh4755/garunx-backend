import { Schema } from "mongoose";
export declare const AuditLog: import("mongoose").Model<
  {
    actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
    action: string;
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
    requestId?: string | null;
  },
  {},
  {},
  {
    id: string;
  },
  import("mongoose").Document<
    unknown,
    {},
    {
      actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
      action: string;
      resourceType: string;
      outcome: "SUCCESS" | "DENIED" | "FAILURE";
      occurredAt: NativeDate;
      actorId?: import("mongoose").Types.ObjectId | null;
      resourceId?: string | null;
      requestId?: string | null;
    },
    {
      id: string;
    },
    {
      versionKey: false;
      strict: "throw";
      collection: string;
    }
  > &
    Omit<
      {
        actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
        action: string;
        resourceType: string;
        outcome: "SUCCESS" | "DENIED" | "FAILURE";
        occurredAt: NativeDate;
        actorId?: import("mongoose").Types.ObjectId | null;
        resourceId?: string | null;
        requestId?: string | null;
      } & {
        _id: import("mongoose").Types.ObjectId;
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
      versionKey: false;
      strict: "throw";
      collection: string;
    },
    {
      actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
      action: string;
      resourceType: string;
      outcome: "SUCCESS" | "DENIED" | "FAILURE";
      occurredAt: NativeDate;
      actorId?: import("mongoose").Types.ObjectId | null;
      resourceId?: string | null;
      requestId?: string | null;
    },
    import("mongoose").Document<
      unknown,
      {},
      {
        actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
        action: string;
        resourceType: string;
        outcome: "SUCCESS" | "DENIED" | "FAILURE";
        occurredAt: NativeDate;
        actorId?: import("mongoose").Types.ObjectId | null;
        resourceId?: string | null;
        requestId?: string | null;
      },
      {
        id: string;
      },
      Omit<import("mongoose").DefaultSchemaOptions, "versionKey" | "collection" | "strict"> & {
        versionKey: false;
        strict: "throw";
        collection: string;
      }
    > &
      Omit<
        {
          actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
          action: string;
          resourceType: string;
          outcome: "SUCCESS" | "DENIED" | "FAILURE";
          occurredAt: NativeDate;
          actorId?: import("mongoose").Types.ObjectId | null;
          resourceId?: string | null;
          requestId?: string | null;
        } & {
          _id: import("mongoose").Types.ObjectId;
        },
        "id"
      > & {
        id: string;
      },
    unknown,
    {
      actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
      action: string;
      resourceType: string;
      outcome: "SUCCESS" | "DENIED" | "FAILURE";
      occurredAt: NativeDate;
      actorId?: import("mongoose").Types.ObjectId | null;
      resourceId?: string | null;
      requestId?: string | null;
    } & {
      _id: import("mongoose").Types.ObjectId;
    } & {
      __v: number;
    }
  >,
  {
    actorRole: "ADMIN" | "USER" | "COORDINATOR" | "SYSTEM";
    action: string;
    resourceType: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: NativeDate;
    actorId?: import("mongoose").Types.ObjectId | null;
    resourceId?: string | null;
    requestId?: string | null;
  } & {
    _id: import("mongoose").Types.ObjectId;
  } & {
    __v: number;
  }
>;
//# sourceMappingURL=audit-log.model.d.ts.map
