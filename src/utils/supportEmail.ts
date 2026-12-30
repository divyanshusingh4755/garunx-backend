// Fixed email copy: support text, images, rejection/deletion reasons and review content stay in authenticated UI.
export const SUPPORT_EMAIL_CONTENT = {
  QUERY_CREATED: [
    "Support query received",
    "Your support query has been received. Sign in to GarunX to review the conversation.",
  ],
  QUERY_NEW_ADMIN: [
    "New support query",
    "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.",
  ],
  QUERY_UNASSIGNED_REPLY: [
    "Support query awaiting review",
    "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.",
  ],
  QUERY_ADMIN_REPLIED: [
    "Support replied",
    "Support has replied to your query. Sign in to GarunX to read the response.",
  ],
  QUERY_REQUESTER_REPLIED: [
    "New support query reply",
    "A requester has replied to a query assigned to you. Open the authorized GarunX dashboard.",
  ],
  QUERY_ASSIGNED: [
    "Support query assigned",
    "A support query has been assigned to you. Open the authorized GarunX dashboard.",
  ],
  QUERY_IN_PROGRESS: [
    "Support query in progress",
    "Your support query is being reviewed. Sign in to GarunX to check its latest status.",
  ],
  QUERY_RESOLVED: [
    "Support query resolved",
    "Your support query has been marked resolved. Sign in to GarunX to review its status.",
  ],
  QUERY_REJECTED: [
    "Support query rejected",
    "Your support query has been rejected. Sign in to GarunX to review the available details.",
  ],
  QUERY_REOPENED: [
    "Support query reopened",
    "Your support query has been reopened. Sign in to GarunX to review its status.",
  ],
  QUERY_DELETED: [
    "Support query removed",
    "Your support query has been removed. Contact GarunX support if you have questions.",
  ],
  REVIEW_RECEIVED: [
    "New review received",
    "You have received a review. Sign in to GarunX to view the available details.",
  ],
  REVIEW_REMOVED_BY_ADMIN: [
    "Review removed",
    "Your review has been removed by an administrator. Contact GarunX support if you have questions.",
  ],
  REVIEW_HIDDEN: [
    "Review hidden",
    "Your review is no longer publicly visible. Sign in to GarunX to review its status.",
  ],
  REVIEW_UNPUBLISHED: [
    "Review unpublished",
    "Your review has been unpublished. Sign in to GarunX to review its status.",
  ],
  REVIEW_PUBLISHED: [
    "Review published",
    "Your review has been published again. Sign in to GarunX to review its status.",
  ],
} as const;
export type SupportEmailCode = keyof typeof SUPPORT_EMAIL_CONTENT;
export function supportEmailContent(
  code: string,
  queryReference?: string,
): { title: string; paragraphs: string[] } | null {
  if (!Object.hasOwn(SUPPORT_EMAIL_CONTENT, code)) return null;
  const [title, body] = SUPPORT_EMAIL_CONTENT[code as SupportEmailCode];
  // Only server-generated query reference, never subject or user-entered content.
  return {
    title,
    paragraphs: [
      body,
      ...(queryReference && /^QRY-[A-F0-9]{8}$/.test(queryReference) && code.startsWith("QUERY_")
        ? ["Query reference: " + queryReference]
        : []),
    ],
  };
}
type QueryState = {
  requesterId: unknown;
  requesterType: string;
  assignedAdminId?: unknown;
  status: string;
  isDeleted: boolean;
};
type ReviewState = {
  reviewerId: unknown;
  revieweeId: unknown;
  direction: string;
  visibility: string;
  isDeleted: boolean;
  deletedBy?: unknown;
};
export const SUPPORT_ADMIN_CODES = new Set([
  "QUERY_NEW_ADMIN",
  "QUERY_UNASSIGNED_REPLY",
  "QUERY_REQUESTER_REPLIED",
  "QUERY_ASSIGNED",
]);
export function queryEmailCurrent(
  code: string,
  q: QueryState,
  recipientId: string,
  role: string,
): boolean {
  const active = !q.isDeleted && ["PENDING", "ONGOING"].includes(q.status);
  if (SUPPORT_ADMIN_CODES.has(code)) {
    if (role !== "ADMIN" || !active) return false;
    if (code === "QUERY_NEW_ADMIN" || code === "QUERY_UNASSIGNED_REPLY") return !q.assignedAdminId;
    return String(q.assignedAdminId) === recipientId;
  }
  if (
    String(q.requesterId) !== recipientId ||
    !["USER", "COORDINATOR"].includes(role) ||
    role !== q.requesterType
  )
    return false;
  switch (code) {
    case "QUERY_CREATED":
      return active;
    case "QUERY_ADMIN_REPLIED":
      return !q.isDeleted && ["ONGOING", "RESOLVED", "PENDING"].includes(q.status);
    case "QUERY_IN_PROGRESS":
    case "QUERY_REOPENED":
      return !q.isDeleted && q.status === "ONGOING";
    case "QUERY_RESOLVED":
      return !q.isDeleted && q.status === "RESOLVED";
    case "QUERY_REJECTED":
      return !q.isDeleted && q.status === "REJECTED";
    case "QUERY_DELETED":
      return q.isDeleted === true;
    default:
      return false;
  }
}
export function reviewEmailCurrent(
  code: string,
  r: ReviewState,
  recipientId: string,
  role: string,
): boolean {
  if (!["CUSTOMER_TO_COORDINATOR", "COORDINATOR_TO_CUSTOMER"].includes(r.direction)) return false;
  const authorRole = r.direction === "CUSTOMER_TO_COORDINATOR" ? "USER" : "COORDINATOR";
  const receiverRole = authorRole === "USER" ? "COORDINATOR" : "USER";
  if (code === "REVIEW_RECEIVED")
    return (
      !r.isDeleted &&
      r.visibility === "PUBLISHED" &&
      String(r.revieweeId) === recipientId &&
      role === receiverRole
    );
  if (String(r.reviewerId) !== recipientId || role !== authorRole) return false;
  switch (code) {
    case "REVIEW_REMOVED_BY_ADMIN":
      return r.isDeleted === true && Boolean(r.deletedBy);
    case "REVIEW_HIDDEN":
      return !r.isDeleted && r.visibility === "HIDDEN";
    case "REVIEW_UNPUBLISHED":
      return !r.isDeleted && r.visibility === "UNPUBLISHED";
    case "REVIEW_PUBLISHED":
      return !r.isDeleted && r.visibility === "PUBLISHED";
    default:
      return false;
  }
}
