import { Schema, Types } from "mongoose";
export interface IAdminApplication {
  fullName: string;
  email: string;
  phoneNumber?: string;
  passwordHash: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decidedBy?: Types.ObjectId | undefined;
  decidedAt?: Date | undefined;
  adminId?: Types.ObjectId | undefined;
}
export declare const AdminApplication: import("mongoose").Model<
  IAdminApplication,
  {},
  {},
  {
    id: string;
  },
  import("mongoose").Document<
    unknown,
    {},
    IAdminApplication,
    {
      id: string;
    },
    import("mongoose").DefaultSchemaOptions
  > &
    Omit<
      IAdminApplication & {
        _id: Types.ObjectId;
      } & {
        __v: number;
      },
      "id"
    > & {
      id: string;
    },
  Schema<
    IAdminApplication,
    import("mongoose").Model<
      IAdminApplication,
      any,
      any,
      any,
      | (import("mongoose").Document<
          unknown,
          any,
          IAdminApplication,
          any,
          import("mongoose").DefaultSchemaOptions
        > &
          IAdminApplication & {
            _id: Types.ObjectId;
          } & {
            __v: number;
          } & {
            id: string;
          })
      | (import("mongoose").Document<
          unknown,
          any,
          IAdminApplication,
          any,
          import("mongoose").DefaultSchemaOptions
        > &
          IAdminApplication & {
            _id: Types.ObjectId;
          } & {
            __v: number;
          }),
      any,
      IAdminApplication
    >,
    {},
    {},
    {},
    {},
    import("mongoose").DefaultSchemaOptions,
    IAdminApplication,
    import("mongoose").Document<
      unknown,
      {},
      IAdminApplication,
      {
        id: string;
      },
      import("mongoose").DefaultSchemaOptions
    > &
      Omit<
        IAdminApplication & {
          _id: Types.ObjectId;
        } & {
          __v: number;
        },
        "id"
      > & {
        id: string;
      },
    {
      fullName?: import("mongoose").SchemaDefinitionProperty<
        string,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      email?: import("mongoose").SchemaDefinitionProperty<
        string,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      phoneNumber?: import("mongoose").SchemaDefinitionProperty<
        string | undefined,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      passwordHash?: import("mongoose").SchemaDefinitionProperty<
        string,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      status?: import("mongoose").SchemaDefinitionProperty<
        "PENDING" | "REJECTED" | "APPROVED",
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      decidedBy?: import("mongoose").SchemaDefinitionProperty<
        Types.ObjectId | undefined,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      decidedAt?: import("mongoose").SchemaDefinitionProperty<
        Date | undefined,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
      adminId?: import("mongoose").SchemaDefinitionProperty<
        Types.ObjectId | undefined,
        IAdminApplication,
        import("mongoose").Document<
          unknown,
          {},
          IAdminApplication,
          {
            id: string;
          },
          import("mongoose").DefaultSchemaOptions
        > &
          Omit<
            IAdminApplication & {
              _id: Types.ObjectId;
            } & {
              __v: number;
            },
            "id"
          > & {
            id: string;
          }
      >;
    },
    IAdminApplication
  >,
  IAdminApplication
>;
//# sourceMappingURL=admin-application.model.d.ts.map
