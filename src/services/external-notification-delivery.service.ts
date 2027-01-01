import type { ClientSession } from "mongoose";
import { OutboxEvent } from "../models/outbox-event.model.js";
import { DOMAIN_EVENTS } from "../events/domain-events.js";
import type { NotificationEmailJobData } from "../queues/notification-email.queue.js";
import { safeQueueJobId, type EmailLogKind } from "../utils/emailAuditPolicy.js";
import { runQueuedEmail } from "./email-delivery-audit.service.js";
import { AdminApplication } from "../models/admin-application.model.js";
import { EmailService } from "../utils/sendEmail.js";

type ExternalData = Exclude<NotificationEmailJobData, { notificationId: string }>;
export async function persistExternalEmail(
  jobId: string,
  referenceId: string,
  data: ExternalData,
  session?: ClientSession,
) {
  if (!safeQueueJobId(jobId)) throw new Error("Invalid external email job ID");
  const eventId = "EMAIL.EXTERNAL_REQUESTED:" + jobId;
  await OutboxEvent.updateOne(
    { eventId },
    {
      $setOnInsert: {
        eventId,
        eventType: DOMAIN_EVENTS.EXTERNAL_EMAIL_REQUESTED,
        aggregateType: "EXTERNAL_EMAIL",
        aggregateId: referenceId,
        payload: { jobId, data },
        status: "PENDING",
        attempts: 0,
      },
    },
    { upsert: true, runValidators: true, ...(session && { session }) },
  );
}

export async function deliverExternalEmail(data: ExternalData, jobId?: string) {
  if (data.kind === "family-tree-invitation")
    return (await import("./family-tree-notification-access.service.js")).deliverExternalInvitation(
      data,
    );
  if (data.kind === "booking-beneficiary")
    return (await import("./booking-email.service.js")).BookingEmailService.deliverBeneficiary(
      data,
      jobId,
    );
  const application = await AdminApplication.findById(data.applicationId)
    .select("email status")
    .lean();
  const expected =
    data.event === "submitted" ? "PENDING" : data.event === "approved" ? "APPROVED" : "REJECTED";
  if (!application?.email || application.status !== expected) return { skipped: true };
  const title =
    data.event === "submitted"
      ? "Admin application received"
      : data.event === "approved"
        ? "Admin application approved"
        : "Admin application rejected";
  const message =
    data.event === "submitted"
      ? "Your application is awaiting review."
      : data.event === "approved"
        ? "Your account has been created. Access requires assigned administrative roles."
        : "Your application was not approved. Contact support if you have questions.";
  return EmailService.sendExternalEmail(application.email, title, { title, paragraphs: [message] });
}

export async function deliverDurableExternalEmail(jobId: string, value: unknown, attempt: number) {
  if (!safeQueueJobId(jobId) || !value || typeof value !== "object")
    throw new Error("Invalid external job");
  const data = value as ExternalData;
  const kind: EmailLogKind =
    data.kind === "family-tree-invitation"
      ? "FAMILY_TREE_INVITATION"
      : data.kind === "booking-beneficiary"
        ? "BOOKING_BENEFICIARY"
        : data.kind === "admin-application"
          ? "ADMIN_APPLICATION"
          : (() => {
              throw new Error("Invalid external kind");
            })();
  const referenceId =
    "requestId" in data
      ? data.requestId
      : "bookingId" in data
        ? data.bookingId
        : data.applicationId;
  return runQueuedEmail(
    {
      kind,
      jobId,
      attempt,
      maxAttempts: 10,
      notificationId: undefined,
      referenceId,
      templateCode: undefined,
    },
    () => deliverExternalEmail(data, jobId),
    async () => {},
  );
}
