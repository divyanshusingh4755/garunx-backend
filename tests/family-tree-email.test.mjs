import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const owner = "111111111111111111111111",
  invitee = "222222222222222222222222",
  member = "333333333333333333333333",
  req = "444444444444444444444444";
let request, users, members, previous, calls, jobs, sent;
const query = (value) => ({
  select() {
    return this;
  },
  lean() {
    return this;
  },
  then(r, j) {
    return Promise.resolve(value()).then(r, j);
  },
});
function matches(doc, filter) {
  return Object.entries(filter).every(([k, v]) =>
    v && typeof v === "object" && "$ne" in v ? doc[k] !== v.$ne : (doc[k] ?? null) === v,
  );
}
globalThis.__familyMock = {
  request: () => query(() => request),
  user: (filter) => query(() => users.find((u) => matches(u, filter))),
  member: (filter) => query(() => members.find((u) => matches(u, filter))),
  count: async () => previous,
  notify: async (p) => {
    calls.push(p);
    return { created: true };
  },
  queue: async (...args) => jobs.push(args),
  send: async (...args) => {
    sent.push(args);
    return { messageId: "test-id" };
  },
};
const mocks = {
  mongoose:
    'export const Types={ObjectId:{isValid:x=>typeof x==="string"&&/^[0-9a-f]{24}$/.test(x)}};',
  "../types/rbac.js": 'export const Role={USER:"USER",COORDINATOR:"COORDINATOR",ADMIN:"ADMIN"};',
  "../models/family-tree-access-request.model.js":
    "export const FamilyTreeAccessRequest={findById:()=>globalThis.__familyMock.request(),countDocuments:(...a)=>globalThis.__familyMock.count(...a)};",
  "../models/user.model.js":
    "export const User={findOne:(...a)=>globalThis.__familyMock.user(...a),exists:(...a)=>globalThis.__familyMock.user(...a)};",
  "../models/family-member.model.js":
    "export const FamilyMember={exists:(...a)=>globalThis.__familyMock.member(...a)};",
  "./notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__familyMock.notify(...a)};",
  "../services/notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__familyMock.notify(...a)};",
  "../queues/notification-email.queue.js":
    "export const notificationEmailQueue={add:(...a)=>globalThis.__familyMock.queue(...a)};",
  "../utils/sendEmail.js":
    "export const EmailService={sendExternalEmail:(...a)=>globalThis.__familyMock.send(...a)};",
  "../services/booking-email.service.js": "export const BookingEmailService={};",
};
const hook = registerHooks({
  resolve(s, c, n) {
    if (s in mocks)
      return { url: "data:text/javascript," + encodeURIComponent(mocks[s]), shortCircuit: true };
    if (s.endsWith(".js") && /familyTreeEmail|family-tree-notification|domain-events/.test(s))
      return n(s.replace(/\.js$/, ".ts"), c);
    return n(s, c);
  },
});
const { NotificationEventHandler } = await import("../src/events/notification-event.handler.ts");
const { isFamilyTreeEmailEligible, deliverExternalInvitation } =
  await import("../src/services/family-tree-notification-access.service.ts");
const { familyTreeEmailContent, FAMILY_TREE_EMAIL_CONTENT } =
  await import("../src/utils/familyTreeEmail.ts");
function reset() {
  delete process.env.FAMILY_TREE_EXTERNAL_INVITATION_EMAIL_ENABLED;
  request = {
    _id: req,
    treeOwnerId: owner,
    familyMemberId: member,
    requesterId: null,
    type: "INVITATION",
    status: "PENDING",
    invitedEmail: "invitee@example.test",
    invitedPhoneNumber: "+123",
    invitationExpiresAt: new Date(Date.now() + 60000),
    createdAt: new Date(),
    invitationTokenHash: "secret-token",
  };
  users = [
    { _id: owner, email: "owner@example.test", role: "USER", isActive: true, isOtpVerified: true },
    {
      _id: invitee,
      email: "invitee@example.test",
      role: "USER",
      isActive: true,
      isOtpVerified: true,
      phoneNumber: "+123",
      verifiedPhoneNumber: "+123",
    },
  ];
  members = [{ _id: member, ownerId: owner, isDeleted: false, linkedUserId: null }];
  previous = 0;
  calls = [];
  jobs = [];
  sent = [];
}
const event = (name) => ({
  eventId: "FAMILY_TREE." + name + ":" + req,
  eventType: "FAMILY_TREE." + name,
  aggregateId: req,
  payload: { requestId: req, rawToken: "secret-payload" },
});
const run = (name) => NotificationEventHandler.handle(event(name));
test("registered invitation goes only to invitee, stable dedupe, no raw contacts or token", async () => {
  reset();
  await run("INVITATION_CREATED");
  await run("INVITATION_CREATED");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].recipientId, invitee);
  assert.equal(calls[0].templateCode, "FAMILY_TREE_INVITATION_RECEIVED");
  assert.equal(calls[0].dedupeKey, calls[1].dedupeKey);
  assert.doesNotMatch(JSON.stringify(calls), /secret|example.test|\+123/);
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, req, invitee, users[1].email, "USER"),
    true,
  );
  request.invitationExpiresAt = new Date(0);
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, req, invitee, users[1].email, "USER"),
    false,
  );
});
test("external opt-in, hashed queue recipient, delivery checks contact and expiry", async () => {
  reset();
  users.pop();
  await run("INVITATION_CREATED");
  assert.equal(jobs.length, 0);
  process.env.FAMILY_TREE_EXTERNAL_INVITATION_EMAIL_ENABLED = "true";
  await run("INVITATION_CREATED");
  assert.equal(jobs.length, 1);
  const [, payload, opts] = jobs[0];
  assert.equal(
    payload.recipientHash,
    createHash("sha256").update(request.invitedEmail).digest("hex"),
  );
  assert.equal(opts.jobId, "family-invite-" + req);
  assert.doesNotMatch(JSON.stringify(jobs), /secret|example.test|\+123/);
  await deliverExternalInvitation(payload);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(JSON.stringify(sent[0][2]), /secret|\+123/);
  request.invitedEmail = "changed@example.test";
  assert.deepEqual(await deliverExternalInvitation(payload), { skipped: true });
  assert.equal(sent.length, 1);
  request.invitedEmail = "invitee@example.test";
  previous = 10;
  assert.deepEqual(await deliverExternalInvitation(payload), { skipped: true });
});
test("unverified accounts never bypass external guard; verified phone-only invitation works", async () => {
  reset();
  process.env.FAMILY_TREE_EXTERNAL_INVITATION_EMAIL_ENABLED = "true";
  users[1].isOtpVerified = false;
  await run("INVITATION_CREATED");
  assert.equal(jobs.length, 0);
  assert.equal(calls.length, 0);
  users[1].isOtpVerified = true;
  request.invitedEmail = null;
  await run("INVITATION_CREATED");
  assert.equal(calls[0].recipientId, invitee);
  calls = [];
  users[1].verifiedPhoneNumber = null;
  await run("INVITATION_CREATED");
  assert.equal(calls.length, 0);
});
test("invitation accepted/rejected routes to correct active users and validates linked membership", async () => {
  reset();
  request.status = "APPROVED";
  request.requesterId = invitee;
  members[0].linkedUserId = invitee;
  await run("INVITATION_ACCEPTED");
  assert.deepEqual(
    calls.map((x) => [x.templateCode, x.recipientId]),
    [
      ["FAMILY_TREE_INVITATION_ACCEPTED", owner],
      ["FAMILY_TREE_INVITATION_ACCESS_GRANTED", invitee],
    ],
  );
  members[0].linkedUserId = null;
  assert.equal(
    await isFamilyTreeEmailEligible(calls[1].templateCode, req, invitee, users[1].email, "USER"),
    false,
  );
  calls = [];
  request.status = "REJECTED";
  await run("INVITATION_REJECTED");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].recipientId, owner);
});
test("discovery join request can be unlinked, approval/rejection follow stored state", async () => {
  reset();
  request.type = "JOIN_REQUEST";
  request.requesterId = invitee;
  request.familyMemberId = null;
  await run("JOIN_REQUESTED");
  assert.deepEqual(
    calls.map((x) => x.recipientId),
    [owner, invitee],
  );
  request.status = "APPROVED";
  calls = [];
  await run("JOIN_APPROVED");
  assert.equal(calls.length, 0);
  request.familyMemberId = member;
  members[0].linkedUserId = invitee;
  await run("JOIN_APPROVED");
  assert.equal(calls[0].recipientId, invitee);
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, req, invitee, users[1].email, "USER"),
    true,
  );
  request.status = "REJECTED";
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, req, invitee, users[1].email, "USER"),
    false,
  );
  calls = [];
  await run("JOIN_REJECTED");
  assert.equal(calls[0].templateCode, "FAMILY_TREE_JOIN_REQUEST_REJECTED");
});
test("member event enables email while keeping existing in-app variables; fixed text omits private fields", async () => {
  reset();
  await NotificationEventHandler.handle({
    eventId: "member-event",
    eventType: "FAMILY_TREE.MEMBER_UPDATED",
    aggregateId: member,
    payload: {
      ownerId: owner,
      familyMemberId: member,
      fullName: "Private Name",
      changedFields: ["gotra", "dob"],
    },
  });
  assert.equal(calls[0].channels.email, true);
  assert.equal(calls[0].variables.fullName, "Private Name");
  for (const code of Object.keys(FAMILY_TREE_EMAIL_CONTENT))
    assert.doesNotMatch(
      JSON.stringify(familyTreeEmailContent(code)),
      /Private Name|gotra|dob|\{\{/i,
    );
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, member, owner, users[0].email, "USER"),
    true,
  );
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, member, invitee, users[1].email, "USER"),
    false,
  );
  members[0].isDeleted = true;
  assert.equal(
    await isFamilyTreeEmailEligible(calls[0].templateCode, member, owner, users[0].email, "USER"),
    false,
  );
});
test("malformed event identifier rejected and obsolete pending event skipped", async () => {
  reset();
  const bad = event("INVITATION_CREATED");
  bad.eventId = "wrong";
  await assert.rejects(() => NotificationEventHandler.handle(bad), /Invalid/);
  request.status = "REJECTED";
  await run("INVITATION_CREATED");
  assert.equal(calls.length, 0);
});
test("producer wiring uses committed access events without contact or token payload (source check)", () => {
  const source = readFileSync(
    new URL("../src/services/family-tree-access-request.service.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /payload: \{ requestId \}, session/);
  assert.match(
    source,
    /withTransaction\(async \(\) => \{[\s\S]*?create\(\[data\], \{ session \}\)[\s\S]*?emitAccessEvent/,
  );
  for (const code of [
    "INVITATION_CREATED",
    "INVITATION_ACCEPTED",
    "INVITATION_REJECTED",
    "JOIN_REQUESTED",
    "JOIN_APPROVED",
    "JOIN_REJECTED",
  ])
    assert.match(source, new RegExp("DOMAIN_EVENTS.FAMILY_TREE_" + code));
});
test.after(() => {
  hook.deregister();
  delete process.env.FAMILY_TREE_EXTERNAL_INVITATION_EMAIL_ENABLED;
});
