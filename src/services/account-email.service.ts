import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { RbacService } from "./rbac.service.js";
import { OutboxEvent } from "../models/outbox-event.model.js";
import { createHash } from "node:crypto";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import { persistExternalEmail } from "../services/external-notification-delivery.service.js";
import type { ClientSession } from "mongoose";

export class AccountEmailService {
  static async queueAccountNotice(params: {
    recipientId: string;
    recipientRole: Role;
    templateCode: string;
    dedupeKey: string;
    variables?: Record<string, string | number | boolean | Date | null | undefined>;
    email?: boolean;
    push?: boolean;
  }) {
    const eventId =
      "ACCOUNT.NOTIFICATION:" + createHash("sha256").update(params.dedupeKey).digest("hex");
    await OutboxEvent.updateOne(
      { eventId },
      {
        $setOnInsert: {
          eventId,
          eventType: DOMAIN_EVENTS.ACCOUNT_NOTIFICATION,
          aggregateType: "USER",
          aggregateId: params.recipientId,
          payload: params,
          status: "PENDING",
          attempts: 0,
        },
      },
      { upsert: true, runValidators: true },
    );
  }

  static async notify(userId: string, role: Role, code: string, eventId: string, email: boolean) {
    try {
      await this.queueAccountNotice({
        recipientId: userId,
        recipientRole: role,
        templateCode: code,
        dedupeKey: `${code}:${eventId}:${userId}`,
        email,
        push: false,
      });
    } catch {
      console.error("[ACCOUNT EMAIL] Could not persist account notification", code);
    }
  }

  static async notifyAdmins(permission: string, code: string, eventId: string) {
    try {
      const admins = User.find({ role: Role.ADMIN, isActive: true, isComplete: true })
        .select("_id email")
        .lean()
        .cursor();
      for await (const admin of admins) {
        try {
          const id = admin._id.toString();
          const access = await RbacService.getUserAccess(id);
          const roles = access?.rbacRoles as unknown as
            | Array<{
                isActive: boolean;
                isSystem: boolean;
                key: string;
                permissions?: Array<{ isActive: boolean; key: string }>;
              }>
            | undefined;
          if (
            access?.role !== Role.ADMIN ||
            !roles?.some(
              (r) =>
                r.isActive &&
                ((r.isSystem && r.key === "SUPER_ADMIN") ||
                  r.permissions?.some((p) => p.isActive && p.key === permission)),
            )
          )
            continue;
          await this.notify(id, Role.ADMIN, code, eventId, Boolean(admin.email));
        } catch {
          console.error("[ACCOUNT EMAIL] Admin notification failed");
        }
      }
    } catch {
      console.error("[ACCOUNT EMAIL] Admin lookup failed");
    }
  }

  static async applicationEmail(
    applicationId: string,
    event: "submitted" | "approved" | "rejected",
    session?: ClientSession,
  ) {
    await persistExternalEmail(
      `admin-application-${applicationId}-${event}`,
      applicationId,
      { kind: "admin-application", applicationId, event },
      session,
    );
  }
}
