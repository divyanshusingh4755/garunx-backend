import { Schema } from "mongoose";
export declare const MenuConfig: import("mongoose").Model<
  {
    key: string;
    items: any;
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
      key: string;
      items: any;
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
        key: string;
        items: any;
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
      key: string;
      items: any;
      updatedBy: import("mongoose").Types.ObjectId;
    } & import("mongoose").DefaultTimestampProps,
    import("mongoose").Document<
      unknown,
      {},
      {
        key: string;
        items: any;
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
          key: string;
          items: any;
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
      key: string;
      items: any;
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
    key: string;
    items: any;
    updatedBy: import("mongoose").Types.ObjectId;
    createdAt: NativeDate;
    updatedAt: NativeDate;
  } & {
    _id: import("mongoose").Types.ObjectId;
  } & {
    __v: number;
  }
>;
//# sourceMappingURL=menu-config.model.d.ts.map
