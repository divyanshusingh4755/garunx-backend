interface EmailDeliveryStateData {
  _id: string;
  leaseToken?: string;
  leaseUntil: Date;
  acceptedAt?: Date;
  expiresAt: Date;
}
export declare const EmailDeliveryState: import("mongoose").Model<
  EmailDeliveryStateData,
  {},
  {},
  {},
  import("mongoose").Document<
    unknown,
    {},
    EmailDeliveryStateData,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    EmailDeliveryStateData &
    Required<{
      _id: string;
    }> & {
      __v: number;
    } & {
      id: string;
    },
  any,
  EmailDeliveryStateData
>;
export {};
//# sourceMappingURL=email-delivery-state.model.d.ts.map
