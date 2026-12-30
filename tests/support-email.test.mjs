import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
const customer = "111111111111111111111111",
  coordinator = "222222222222222222222222",
  admin = "333333333333333333333333",
  viewer = "444444444444444444444444",
  queryId = "555555555555555555555555",
  reviewId = "666666666666666666666666",
  messageId = "777777777777777777777777";
let query, review, users, notifications, messageExists;
const q = (value) => ({
  select() {
    return this;
  },
  populate() {
    return this;
  },
  lean() {
    return this;
  },
  then(resolve, reject) {
    return Promise.resolve(value()).then(resolve, reject);
  },
  async *cursor() {
    yield* value();
  },
});
const matches = (u, f) => Object.entries(f).every(([k, v]) => u[k] === v);
globalThis.__supportMock = {
  query: () => q(() => query),
  review: () => q(() => review),
  user: (f) => q(() => users.find((u) => matches(u, f))),
  users: (f) => q(() => users.filter((u) => matches(u, f))),
  message: async (f) =>
    messageExists &&
    f._id === messageId &&
    f.queryId === queryId &&
    f.senderId === query.requesterId &&
    f.senderType === query.requesterType,
  notify: async (p) => {
    notifications.push(p);
    return { created: true };
  },
};
const mocked = {
  mongoose:
    'export const Types={ObjectId:{isValid:x=>typeof x==="string"&&/^[a-f0-9]{24}$/.test(x)}};',
  "../types/rbac.js": 'export const Role={ADMIN:"ADMIN",USER:"USER",COORDINATOR:"COORDINATOR"};',
  "../models/userQuery.model.js":
    "export const UserQuery={findById:(...a)=>globalThis.__supportMock.query(...a)};",
  "../models/review.model.js":
    "export const Review={findById:(...a)=>globalThis.__supportMock.review(...a)};",
  "../models/userQueryMessage.model.js":
    "export const UserQueryMessage={exists:(...a)=>globalThis.__supportMock.message(...a)};",
  "../models/user.model.js":
    "export const User={findOne:(...a)=>globalThis.__supportMock.user(...a),exists:(...a)=>globalThis.__supportMock.user(...a),find:(...a)=>globalThis.__supportMock.users(...a)};",
  "./notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__supportMock.notify(...a)};",
  "../services/notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__supportMock.notify(...a)};",
  "../services/booking-email.service.js": "export const BookingEmailService={};",
};
const hook = registerHooks({
  resolve(s, c, n) {
    if (s in mocked)
      return { url: "data:text/javascript," + encodeURIComponent(mocked[s]), shortCircuit: true };
    if (s.endsWith(".js") && /supportEmail|support-email|familyResearchEmail|domain-events/.test(s))
      return n(s.replace(/\.js$/, ".ts"), c);
    return n(s, c);
  },
});
const { NotificationEventHandler } = await import("../src/events/notification-event.handler.ts");
const { authorizedSupportEmail } = await import("../src/services/support-email-access.service.ts");
const { supportEmailContent, SUPPORT_EMAIL_CONTENT } = await import("../src/utils/supportEmail.ts");
const { renderEmail } = await import("../src/utils/emailLayout.ts");
function reset() {
  query = {
    _id: queryId,
    requesterId: customer,
    requesterType: "USER",
    queryReference: "QRY-1234ABCD",
    status: "PENDING",
    isDeleted: false,
    subject: "secret subject",
    latestMessage: "secret msg",
  };
  review = {
    _id: reviewId,
    reviewerId: customer,
    revieweeId: coordinator,
    direction: "CUSTOMER_TO_COORDINATOR",
    visibility: "PUBLISHED",
    isDeleted: false,
    review: "secret review",
  };
  const adminRole = (p) => [
    { isActive: true, key: "CUSTOM", permissions: [{ isActive: true, key: p }] },
  ];
  users = [
    {
      _id: customer,
      role: "USER",
      email: "customer@example.test",
      isActive: true,
      isOtpVerified: true,
    },
    {
      _id: coordinator,
      role: "COORDINATOR",
      email: "coordinator@example.test",
      isActive: true,
      isOtpVerified: true,
    },
    {
      _id: admin,
      role: "ADMIN",
      email: "admin@example.test",
      isActive: true,
      isComplete: true,
      rbacRoles: adminRole("user_query.read"),
    },
    {
      _id: viewer,
      role: "ADMIN",
      email: "viewer@example.test",
      isActive: true,
      isComplete: true,
      rbacRoles: adminRole("other.read"),
    },
  ];
  notifications = [];
  messageExists = true;
}
const newQuery = (name) => ({
  eventType: "QUERY." + name,
  eventId: "QUERY." + name + ":" + (name === "UNASSIGNED_REPLY" ? messageId : queryId),
  aggregateId: queryId,
  payload: { queryId, ...(name === "UNASSIGNED_REPLY" ? { messageId } : {}), subject: "secret" },
});
const oldQuery = (name) => ({
  eventType: "QUERY." + name,
  eventId: "QUERY." + name + ":event",
  aggregateId: queryId,
  payload: {
    queryId,
    queryReference: query.queryReference,
    requesterId: query.requesterId,
    requesterType: query.requesterType,
    assignedAdminId: admin,
    subject: "private subject",
    reason: "private reason",
  },
});
const newReview = (visibility) => ({
  eventType: "REVIEW.VISIBILITY_CHANGED",
  eventId: "REVIEW.VISIBILITY_CHANGED:" + reviewId + ":123456789",
  aggregateId: reviewId,
  payload: { reviewId, visibility },
});
const oldReview = (name) => ({
  eventType: "REVIEW." + name,
  eventId: "REVIEW." + name + ":event",
  aggregateId: reviewId,
  payload: {
    reviewId,
    reviewerId: review.reviewerId,
    revieweeId: review.revieweeId,
    direction: review.direction,
    bookingReference: "BKG-123",
    rating: 4,
    reason: "secret reason",
  },
});
test("new query receipt and authorized unassigned admin alert; email only, deterministic keys", async () => {
  reset();
  await NotificationEventHandler.handle(newQuery("CREATED"));
  await NotificationEventHandler.handle(newQuery("CREATED"));
  assert.deepEqual(
    notifications.map((n) => [n.templateCode, n.recipientId]),
    [
      ["QUERY_CREATED", customer],
      ["QUERY_NEW_ADMIN", admin],
      ["QUERY_CREATED", customer],
      ["QUERY_NEW_ADMIN", admin],
    ],
  );
  assert.deepEqual(notifications[0].channels, { email: true, push: false, inApp: false });
  assert.equal(notifications[0].dedupeKey, notifications[2].dedupeKey);
  assert.doesNotMatch(JSON.stringify(notifications), /secret/);
});
test("coordinator request, assignment before created alert, and unassigned reply validation", async () => {
  reset();
  query.requesterId = coordinator;
  query.requesterType = "COORDINATOR";
  query.assignedAdminId = admin;
  await NotificationEventHandler.handle(newQuery("CREATED"));
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].recipientId, coordinator);
  notifications = [];
  delete query.assignedAdminId;
  await NotificationEventHandler.handle(newQuery("UNASSIGNED_REPLY"));
  assert.equal(notifications[0].recipientId, admin);
  notifications = [];
  messageExists = false;
  await NotificationEventHandler.handle(newQuery("UNASSIGNED_REPLY"));
  assert.equal(notifications.length, 0);
});
test("existing reply/assignment/review events enable email and retain push/variables", async () => {
  reset();
  for (const name of [
    "REQUESTER_REPLIED",
    "ASSIGNED",
    "ADMIN_REPLIED",
    "RESOLVED",
    "REJECTED",
    "REOPENED",
    "DELETED",
  ])
    await NotificationEventHandler.handle(oldQuery(name));
  assert.equal(notifications.length, 7);
  assert.ok(notifications.every((n) => n.channels.email && n.channels.push));
  assert.equal(notifications[0].recipientId, admin);
  assert.equal(notifications[2].recipientId, customer);
  await NotificationEventHandler.handle(oldReview("CREATED"));
  assert.equal(notifications.at(-1).templateCode, "REVIEW_RECEIVED");
  assert.equal(notifications.at(-1).recipientId, coordinator);
  assert.equal(notifications.at(-1).channels.email, true);
});
test("admin assignment and reply delivery checks fresh read permission, current assignment, current email", async () => {
  reset();
  query.assignedAdminId = admin;
  const code = "QUERY_ASSIGNED";
  assert.ok(await authorizedSupportEmail(code, queryId, admin, "ADMIN", users[2].email));
  assert.equal(
    await authorizedSupportEmail(code, queryId, admin, "ADMIN", "old@example.test"),
    null,
  );
  query.assignedAdminId = viewer;
  assert.equal(await authorizedSupportEmail(code, queryId, admin, "ADMIN", users[2].email), null);
  query.assignedAdminId = admin;
  users[2].rbacRoles[0].permissions[0].isActive = false;
  assert.equal(await authorizedSupportEmail(code, queryId, admin, "ADMIN", users[2].email), null);
});
test("query state notices suppressed after state changes and recipient checks", async () => {
  reset();
  query.status = "ONGOING";
  await NotificationEventHandler.handle(newQuery("IN_PROGRESS"));
  assert.equal(notifications[0].templateCode, "QUERY_IN_PROGRESS");
  const content = await authorizedSupportEmail(
    "QUERY_IN_PROGRESS",
    queryId,
    customer,
    "USER",
    users[0].email,
  );
  assert.ok(content.paragraphs.includes("Query reference: QRY-1234ABCD"));
  assert.equal(
    await authorizedSupportEmail(
      "QUERY_IN_PROGRESS",
      queryId,
      coordinator,
      "COORDINATOR",
      users[1].email,
    ),
    null,
  );
  query.status = "RESOLVED";
  assert.equal(
    await authorizedSupportEmail("QUERY_IN_PROGRESS", queryId, customer, "USER", users[0].email),
    null,
  );
  assert.ok(
    await authorizedSupportEmail("QUERY_RESOLVED", queryId, customer, "USER", users[0].email),
  );
  query.isDeleted = true;
  assert.equal(
    await authorizedSupportEmail("QUERY_RESOLVED", queryId, customer, "USER", users[0].email),
    null,
  );
  assert.ok(
    await authorizedSupportEmail("QUERY_DELETED", queryId, customer, "USER", users[0].email),
  );
});
test("review visibility email only to author, stale visibility and deleted reviews skipped", async () => {
  reset();
  review.visibility = "HIDDEN";
  await NotificationEventHandler.handle(newReview("HIDDEN"));
  assert.equal(notifications[0].recipientId, customer);
  assert.equal(notifications[0].templateCode, "REVIEW_HIDDEN");
  assert.ok(
    await authorizedSupportEmail("REVIEW_HIDDEN", reviewId, customer, "USER", users[0].email),
  );
  assert.equal(
    await authorizedSupportEmail(
      "REVIEW_RECEIVED",
      reviewId,
      coordinator,
      "COORDINATOR",
      users[1].email,
    ),
    null,
  );
  review.visibility = "PUBLISHED";
  assert.equal(
    await authorizedSupportEmail("REVIEW_HIDDEN", reviewId, customer, "USER", users[0].email),
    null,
  );
  assert.ok(
    await authorizedSupportEmail(
      "REVIEW_RECEIVED",
      reviewId,
      coordinator,
      "COORDINATOR",
      users[1].email,
    ),
  );
  review.isDeleted = true;
  review.deletedBy = admin;
  assert.equal(
    await authorizedSupportEmail(
      "REVIEW_RECEIVED",
      reviewId,
      coordinator,
      "COORDINATOR",
      users[1].email,
    ),
    null,
  );
  assert.ok(
    await authorizedSupportEmail(
      "REVIEW_REMOVED_BY_ADMIN",
      reviewId,
      customer,
      "USER",
      users[0].email,
    ),
  );
});
test("reverse-direction review roles, inactive/unverified account and invalid direction", async () => {
  reset();
  review.direction = "COORDINATOR_TO_CUSTOMER";
  review.reviewerId = coordinator;
  review.revieweeId = customer;
  assert.ok(
    await authorizedSupportEmail("REVIEW_RECEIVED", reviewId, customer, "USER", users[0].email),
  );
  users[0].isOtpVerified = false;
  assert.equal(
    await authorizedSupportEmail("REVIEW_RECEIVED", reviewId, customer, "USER", users[0].email),
    null,
  );
  users[0].isOtpVerified = true;
  review.direction = "unknown";
  assert.equal(
    await authorizedSupportEmail("REVIEW_RECEIVED", reviewId, customer, "USER", users[0].email),
    null,
  );
});
test("malformed event identity rejected; legacy text omitted from branded email", async () => {
  reset();
  const e = newQuery("CREATED");
  e.eventId = "wrong";
  await assert.rejects(() => NotificationEventHandler.handle(e), /Invalid/);
  for (const code of Object.keys(SUPPORT_EMAIL_CONTENT)) {
    const content = supportEmailContent(code, "<script>secret subject</script>");
    const rendered = renderEmail(content);
    assert.ok(rendered.html.includes(content.title));
    assert.doesNotMatch(JSON.stringify(rendered), /secret subject|<script>/);
  }
  assert.equal(supportEmailContent("UNRELATED"), null);
});
test("producer wiring uses same transaction, optional review preference preserved, seed all 16 codes", () => {
  const src = readFileSync(
    new URL("../src/services/userQuery.services.ts", import.meta.url),
    "utf8",
  );
  for (const name of ["QUERY_CREATED", "QUERY_UNASSIGNED_REPLY", "QUERY_IN_PROGRESS"])
    assert.match(src, new RegExp("eventType: DOMAIN_EVENTS." + name + "[\\s\\S]{0,350}session"));
  const reviewSrc = readFileSync(
    new URL("../src/services/review.services.ts", import.meta.url),
    "utf8",
  );
  assert.match(reviewSrc, /previousVisibility !== reviewDocument.visibility/);
  assert.match(reviewSrc, /eventType: DOMAIN_EVENTS.REVIEW_VISIBILITY_CHANGED[\s\S]{0,350}session/);
  const seed = readFileSync(
    new URL("../src/scripts/seed-support-email-phase7.js", import.meta.url),
    "utf8",
  );
  for (const code of Object.keys(SUPPORT_EMAIL_CONTENT)) assert.ok(seed.includes(code));
  assert.match(seed, /"code": "REVIEW_RECEIVED"[\s\S]*?"preferenceMode": "OPTIONAL"/);
});
test.after(() => hook.deregister());
