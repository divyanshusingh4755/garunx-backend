// Select GarunX database first. Insert missing definitions; preserve custom templates.
const phase6Templates = [
  {
    code: "FAMILY_RESEARCH_REQUEST_CREATED",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Family research request received",
    message:
      "Your family member research request has been created. The fee is {{amount}}. Research begins after payment is verified. Open GarunX to review the request and pay securely.",
    emailSubject: "Family research request received",
    emailBody:
      "Your family member research request has been created. The fee is {{amount}}. Research begins after payment is verified. Open GarunX to review the request and pay securely.",
    pushTitle: "Family research request received",
    pushMessage:
      "Your family member research request has been created. The fee is {{amount}}. Research begins after payment is verified. Open GarunX to review the request and pay securely.",
    isActive: true,
  },
  {
    code: "FAMILY_RESEARCH_PAYMENT_CONFIRMED",
    type: "PAYMENT",
    category: "PAYMENT",
    preferenceMode: "REQUIRED",
    title: "Family research payment confirmed",
    message:
      "Your payment of {{amount}} has been verified. Your research request has passed payment verification. Open GarunX to view the latest status.",
    emailSubject: "Family research payment confirmed",
    emailBody:
      "Your payment of {{amount}} has been verified. Your research request has passed payment verification. Open GarunX to view the latest status.",
    pushTitle: "Family research payment confirmed",
    pushMessage:
      "Your payment of {{amount}} has been verified. Your research request has passed payment verification. Open GarunX to view the latest status.",
    isActive: true,
  },
  {
    code: "FAMILY_RESEARCH_PAID_ADMIN",
    type: "PAYMENT",
    category: "PAYMENT",
    preferenceMode: "REQUIRED",
    title: "Paid family research request",
    message:
      "A paid family research request is awaiting processing. Open the authorized GarunX dashboard to review it.",
    emailSubject: "Paid family research request",
    emailBody:
      "A paid family research request is awaiting processing. Open the authorized GarunX dashboard to review it.",
    pushTitle: "Paid family research request",
    pushMessage:
      "A paid family research request is awaiting processing. Open the authorized GarunX dashboard to review it.",
    isActive: true,
  },
  {
    code: "FAMILY_RESEARCH_COMPLETED",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Family research completed",
    message:
      "Your family member research has been completed. Sign in to GarunX to review the result securely.",
    emailSubject: "Family research completed",
    emailBody:
      "Your family member research has been completed. Sign in to GarunX to review the result securely.",
    pushTitle: "Family research completed",
    pushMessage:
      "Your family member research has been completed. Sign in to GarunX to review the result securely.",
    isActive: true,
  },
  {
    code: "FAMILY_RESEARCH_CANCELLED",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Family research cancelled",
    message:
      "Your unpaid family research request has been cancelled. Open GarunX to review its latest status.",
    emailSubject: "Family research cancelled",
    emailBody:
      "Your unpaid family research request has been cancelled. Open GarunX to review its latest status.",
    pushTitle: "Family research cancelled",
    pushMessage:
      "Your unpaid family research request has been cancelled. Open GarunX to review its latest status.",
    isActive: true,
  },
  {
    code: "FAMILY_RESEARCH_REFUND_PENDING",
    type: "PAYMENT",
    category: "PAYMENT",
    preferenceMode: "REQUIRED",
    title: "Family research refund pending",
    message:
      "Your family research request was cancelled and your verified payment of {{amount}} is awaiting refund processing. Once processed, the refund will be credited to your GarunX wallet. Open GarunX to check the status.",
    emailSubject: "Family research refund pending",
    emailBody:
      "Your family research request was cancelled and your verified payment of {{amount}} is awaiting refund processing. Once processed, the refund will be credited to your GarunX wallet. Open GarunX to check the status.",
    pushTitle: "Family research refund pending",
    pushMessage:
      "Your family research request was cancelled and your verified payment of {{amount}} is awaiting refund processing. Once processed, the refund will be credited to your GarunX wallet. Open GarunX to check the status.",
    isActive: true,
  },
  {
    code: "FAMILY_RESEARCH_REFUND_PENDING_ADMIN",
    type: "PAYMENT",
    category: "PAYMENT",
    preferenceMode: "REQUIRED",
    title: "Family research refund awaiting processing",
    message:
      "A family research refund requires processing. Open the authorized GarunX dashboard to review the request.",
    emailSubject: "Family research refund awaiting processing",
    emailBody:
      "A family research refund requires processing. Open the authorized GarunX dashboard to review the request.",
    pushTitle: "Family research refund awaiting processing",
    pushMessage:
      "A family research refund requires processing. Open the authorized GarunX dashboard to review the request.",
    isActive: true,
  },
];
const collection = db.getCollection("notificationtemplates");
printjson(
  collection.bulkWrite(
    phase6Templates.map((t) => ({
      updateOne: {
        filter: { code: t.code },
        update: { $setOnInsert: { ...t, createdAt: new Date(), updatedAt: new Date() } },
        upsert: true,
      },
    })),
  ),
);
for (const t of phase6Templates) {
  for (const key of ["emailSubject", "emailBody"]) {
    collection.updateOne(
      { code: t.code, $or: [{ [key]: { $exists: false } }, { [key]: null }, { [key]: "" }] },
      { $set: { [key]: t[key], updatedAt: new Date() } },
    );
  }
}
printjson(
  collection
    .find(
      { code: { $in: phase6Templates.map((t) => t.code) } },
      { code: 1, isActive: 1, emailSubject: 1, preferenceMode: 1 },
    )
    .toArray(),
);
