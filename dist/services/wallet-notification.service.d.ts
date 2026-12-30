import { Types } from "mongoose";
interface FinancialEvent {
  eventId: string;
  eventType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}
export declare class WalletNotificationService {
  static handleWallet(params: FinancialEvent): Promise<
    | {
        notification: null;
        created: boolean;
        skipped: boolean;
        skipReason: string;
        delivery: {
          inApp: boolean;
          email: boolean;
          push: boolean;
        };
      }
    | {
        notification: import("mongoose").Document<
          unknown,
          {},
          import("../models/notification.model.js").INotification,
          {},
          import("mongoose").DefaultSchemaOptions
        > &
          import("../models/notification.model.js").INotification &
          Required<{
            _id: Types.ObjectId;
          }> & {
            __v: number;
          } & {
            id: string;
          };
        created: boolean;
        skipped: boolean;
        delivery: {
          inApp: boolean;
          email: string | boolean;
          push: string | boolean;
        };
        skipReason?: never;
      }
    | {
        notification: import("mongoose").Document<
          unknown,
          {},
          import("../models/notification.model.js").INotification,
          {},
          import("mongoose").DefaultSchemaOptions
        > &
          import("../models/notification.model.js").INotification &
          Required<{
            _id: Types.ObjectId;
          }> & {
            __v: number;
          } & {
            id: string;
          };
        created: boolean;
        delivery: {
          inApp: boolean;
          email: string | boolean;
          push: string | boolean;
        };
        skipped?: never;
        skipReason?: never;
      }
    | {
        skipped: boolean;
        reason: string;
      }
  >;
  static handleWithdrawal(params: FinancialEvent): Promise<
    | {
        notification: null;
        created: boolean;
        skipped: boolean;
        skipReason: string;
        delivery: {
          inApp: boolean;
          email: boolean;
          push: boolean;
        };
      }
    | {
        notification: import("mongoose").Document<
          unknown,
          {},
          import("../models/notification.model.js").INotification,
          {},
          import("mongoose").DefaultSchemaOptions
        > &
          import("../models/notification.model.js").INotification &
          Required<{
            _id: Types.ObjectId;
          }> & {
            __v: number;
          } & {
            id: string;
          };
        created: boolean;
        skipped: boolean;
        delivery: {
          inApp: boolean;
          email: string | boolean;
          push: string | boolean;
        };
        skipReason?: never;
      }
    | {
        notification: import("mongoose").Document<
          unknown,
          {},
          import("../models/notification.model.js").INotification,
          {},
          import("mongoose").DefaultSchemaOptions
        > &
          import("../models/notification.model.js").INotification &
          Required<{
            _id: Types.ObjectId;
          }> & {
            __v: number;
          } & {
            id: string;
          };
        created: boolean;
        delivery: {
          inApp: boolean;
          email: string | boolean;
          push: string | boolean;
        };
        skipped?: never;
        skipReason?: never;
      }
    | {
        skipped: boolean;
        reason: string;
      }
  >;
}
export {};
//# sourceMappingURL=wallet-notification.service.d.ts.map
