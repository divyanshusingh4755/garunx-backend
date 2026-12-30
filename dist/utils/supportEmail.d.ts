export declare const SUPPORT_EMAIL_CONTENT: {
  readonly QUERY_CREATED: readonly [
    "Support query received",
    "Your support query has been received. Sign in to GarunX to review the conversation.",
  ];
  readonly QUERY_NEW_ADMIN: readonly [
    "New support query",
    "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.",
  ];
  readonly QUERY_UNASSIGNED_REPLY: readonly [
    "Support query awaiting review",
    "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.",
  ];
  readonly QUERY_ADMIN_REPLIED: readonly [
    "Support replied",
    "Support has replied to your query. Sign in to GarunX to read the response.",
  ];
  readonly QUERY_REQUESTER_REPLIED: readonly [
    "New support query reply",
    "A requester has replied to a query assigned to you. Open the authorized GarunX dashboard.",
  ];
  readonly QUERY_ASSIGNED: readonly [
    "Support query assigned",
    "A support query has been assigned to you. Open the authorized GarunX dashboard.",
  ];
  readonly QUERY_IN_PROGRESS: readonly [
    "Support query in progress",
    "Your support query is being reviewed. Sign in to GarunX to check its latest status.",
  ];
  readonly QUERY_RESOLVED: readonly [
    "Support query resolved",
    "Your support query has been marked resolved. Sign in to GarunX to review its status.",
  ];
  readonly QUERY_REJECTED: readonly [
    "Support query rejected",
    "Your support query has been rejected. Sign in to GarunX to review the available details.",
  ];
  readonly QUERY_REOPENED: readonly [
    "Support query reopened",
    "Your support query has been reopened. Sign in to GarunX to review its status.",
  ];
  readonly QUERY_DELETED: readonly [
    "Support query removed",
    "Your support query has been removed. Contact GarunX support if you have questions.",
  ];
  readonly REVIEW_RECEIVED: readonly [
    "New review received",
    "You have received a review. Sign in to GarunX to view the available details.",
  ];
  readonly REVIEW_REMOVED_BY_ADMIN: readonly [
    "Review removed",
    "Your review has been removed by an administrator. Contact GarunX support if you have questions.",
  ];
  readonly REVIEW_HIDDEN: readonly [
    "Review hidden",
    "Your review is no longer publicly visible. Sign in to GarunX to review its status.",
  ];
  readonly REVIEW_UNPUBLISHED: readonly [
    "Review unpublished",
    "Your review has been unpublished. Sign in to GarunX to review its status.",
  ];
  readonly REVIEW_PUBLISHED: readonly [
    "Review published",
    "Your review has been published again. Sign in to GarunX to review its status.",
  ];
};
export type SupportEmailCode = keyof typeof SUPPORT_EMAIL_CONTENT;
export declare function supportEmailContent(
  code: string,
  queryReference?: string,
): {
  title: string;
  paragraphs: string[];
} | null;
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
export declare const SUPPORT_ADMIN_CODES: Set<string>;
export declare function queryEmailCurrent(
  code: string,
  q: QueryState,
  recipientId: string,
  role: string,
): boolean;
export declare function reviewEmailCurrent(
  code: string,
  r: ReviewState,
  recipientId: string,
  role: string,
): boolean;
export {};
//# sourceMappingURL=supportEmail.d.ts.map
