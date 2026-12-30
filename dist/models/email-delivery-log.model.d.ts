import { Types } from "mongoose";
import {
  type EmailLogKind,
  type EmailLogStatus,
  type EmailFailureCode,
} from "../utils/emailAuditPolicy.js";
interface EmailDeliveryLogData {
  kind: EmailLogKind;
  status: EmailLogStatus;
  source: "DIRECT" | "QUEUE";
  notificationId?: Types.ObjectId;
  referenceId?: Types.ObjectId;
  templateCode?: string;
  queueJobId?: string;
  attempt?: number;
  maxAttempts?: number;
  finalAttempt?: boolean;
  errorCode?: EmailFailureCode;
  startedAt: Date;
  finishedAt?: Date;
  acceptedAt?: Date;
  durationMs?: number;
  expiresAt: Date;
}
export declare const EmailDeliveryLog: import("mongoose").Model<
  EmailDeliveryLogData,
  {},
  {},
  {},
  import("mongoose").Document<
    unknown,
    {},
    EmailDeliveryLogData,
    {},
    import("mongoose").DefaultSchemaOptions
  > &
    EmailDeliveryLogData & {
      _id: Types.ObjectId;
    } & {
      __v: number;
    } & {
      id: string;
    },
  any,
  EmailDeliveryLogData
>;
export {};
//# sourceMappingURL=email-delivery-log.model.d.ts.map
