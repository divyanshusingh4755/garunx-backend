// Isolated HTTP integration test: use real Express routes, token verification,
// RBAC middleware, Mongoose schema validation and in-memory stand-ins for DB I/O.
// No database, Redis, emails or production credentials are used.
import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import homepageRoutes from "../.homepage-test-dist/routes/homepage.routes.js";
import { Homepage, HomepageEnquiry } from "../.homepage-test-dist/models/homepage.model.js";
import { User } from "../.homepage-test-dist/models/user.model.js";
import { Session } from "../.homepage-test-dist/models/session.model.js";
import { AuthorizationPolicy } from "../.homepage-test-dist/models/authorization-policy.model.js";
import { AuthorizationService } from "../.homepage-test-dist/services/authorization.service.js";
import { AuditLogService } from "../.homepage-test-dist/services/audit-log.service.js";
import { defaultHomepage } from "../.homepage-test-dist/config/homepage-content.js";

process.env.JWT_ACCESS_SECRET = "homepage-test-only-secret";
const clone = value => structuredClone(value);
const id = () => new Types.ObjectId().toString();
const admin = id(), readOnly = id(), statusOnly = id(), customer = id(), inactive = id();
const permissions = new Map([
  [admin, ["branding.read", "branding.update", "user_query.read", "user_query.status"]],
  [readOnly, ["branding.read", "user_query.read"]],
  [statusOnly, ["user_query.status"]],
]);
const token = (userId, role = "ADMIN", familyId = "test-family") =>
  jwt.sign({ userId, role, familyId }, process.env.JWT_ACCESS_SECRET, { expiresIn: "5m", algorithm: "HS256" });
User.exists = async ({ _id }) => _id === inactive ? null : { _id };
Session.exists = async ({ familyId }) => familyId === "revoked" ? null : { _id: "session" };
AuthorizationService.resolve = async userId => ({
  userId, role: "ADMIN", roles: [], permissions: new Set(permissions.get(userId) || []), isSuperAdmin: false,
});
AuthorizationPolicy.findOne = () => ({ lean: async () => null });
const audits = [];
AuditLogService.record = async event => { audits.push(clone(event)); };
const fullToken = token(admin), readToken = token(readOnly), statusToken = token(statusOnly);
let stored = null;
let enquiryRows = [];
const duplicate = () => Object.assign(new Error("duplicate"), { code: 11000 });
const matches = (row, filter) => Object.entries(filter).every(([key, value]) => {
  if (key === "$and") return value.every(condition => matches(row, condition));
  if (key === "$or") return value.some(condition => matches(row, condition));
  if (value instanceof RegExp) return value.test(String(row[key] ?? ""));
  if (value && typeof value === "object" && "$exists" in value) return (row[key] !== undefined) === value.$exists;
  return row[key] === value;
});
Homepage.findById = filterId => ({ select: () => ({ lean: async () => {
  assert.equal(filterId, "public-homepage");
  return stored ? clone(stored) : null;
} }) });
Homepage.create = async input => {
  await new Homepage(input).validate();
  if (stored) throw duplicate();
  stored = { ...clone(input), updatedAt: new Date() };
  return clone(stored);
};
Homepage.findOneAndUpdate = async (filter, update, options) => {
  assert.equal(filter._id, "public-homepage");
  assert.equal(options.runValidators, true);
  assert.equal(update.$inc.revision, 1);
  if (stored && !matches(stored, filter)) return null;
  if (!stored && !options.upsert) return null;
  stored = { ...(stored ?? { _id: filter._id }), ...clone(update.$set), revision: (stored?.revision ?? 0) + 1, updatedAt: new Date() };
  await new Homepage(stored).validate();
  return clone(stored);
};

HomepageEnquiry.create = async input => {
  const doc = new HomepageEnquiry(input);
  await doc.validate();
  const row = { ...doc.toObject(), _id: doc._id.toString(), createdAt: new Date(), updatedAt: new Date() };
  enquiryRows.unshift(row);
  return { id: row._id };
};
HomepageEnquiry.find = filter => {
  let from = 0, limit = 20;
  const q = {
    sort(order) { assert.deepEqual(order, { createdAt: -1, _id: -1 }); return q; },
    skip(n) { from = n; return q; },
    limit(n) { limit = n; return q; },
    async lean() { return clone(enquiryRows.filter(row => matches(row, filter)).slice(from, from + limit)); },
  };
  return q;
};
HomepageEnquiry.countDocuments = async filter => enquiryRows.filter(row => matches(row, filter)).length;
HomepageEnquiry.findById = key => ({ lean: async () => clone(enquiryRows.find(row => row._id === key) ?? null) });
HomepageEnquiry.exists = async filter => enquiryRows.find(row => matches(row, filter)) ?? null;
HomepageEnquiry.findOneAndUpdate = (filter, update, options) => ({
  lean: async () => {
    assert.equal(options.runValidators, true);
    const row = enquiryRows.find(row => matches(row, filter));
    if (!row) return null;
    Object.assign(row, clone(update.$set), { updatedAt: new Date() });
    await new HomepageEnquiry(row).validate();
    return clone(row);
  },
});

const app = express();
app.use(express.json());
app.use("/api/homepage", homepageRoutes);
app.use((error, _req, res, _next) => {
  console.error("Unexpected integration error:", error);
  res.status(500).json({ success: false, message: "Unexpected test error" });
});
const server = app.listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening", resolve));
const base = "http://127.0.0.1:" + server.address().port + "/api/homepage";
async function call(method, path="", body, bearer) {
  const res = await fetch(base + path, { method, headers: {
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, headers: res.headers, json: await res.json() };
}
const get = (path="", bearer) => call("GET", path, undefined, bearer);
const put = (path, body, bearer=fullToken) => call("PUT", path, body, bearer);
const patch = (path, body, bearer=fullToken) => call("PATCH", path, body, bearer);
const post = body => call("POST", "/enquiries", body);
const sectionPath = section => "/admin/sections/" + section;

try {
  const pub = await get();
  assert.deepEqual(pub.json, { success: true, data: defaultHomepage });
  assert.equal(stored, null);
  assert.equal((await get("/admin")).status, 401);
  assert.equal((await get("/admin", token(customer, "USER"))).status, 403);
  assert.equal((await get("/admin", token(inactive))).status, 401);
  assert.equal((await get("/admin", token(admin, "ADMIN", "revoked"))).status, 401);
  assert.equal((await get("/admin", statusToken)).status, 403);
  const initial = await get("/admin", fullToken);
  assert.equal(initial.json.meta.source, "DEFAULT");
  assert.equal(initial.json.meta.revision, 0);
  assert.equal(initial.headers.get("cache-control"), "no-store");
  assert.deepEqual(initial.json.sections, Object.keys(defaultHomepage));
  assert.equal((await get(sectionPath("hero"), readToken)).json.data.title, defaultHomepage.hero.title);
  for (const invalid of ["__proto__", "constructor", "unknown"]) {
    assert.equal((await get(sectionPath(invalid), fullToken)).status, 400);
    assert.equal((await put(sectionPath(invalid), { expectedRevision: 0, content: {} })).status, 400);
  }
  assert.equal((await put(sectionPath("hero"), { expectedRevision: 0, content: defaultHomepage.hero }, readToken)).status, 403);
  for (const invalid of [undefined, -1, 0.5, "0", null]) {
    assert.equal((await put(sectionPath("hero"), { expectedRevision: invalid, content: defaultHomepage.hero })).status, 400);
  }
  assert.equal((await put(sectionPath("hero"), { expectedRevision: 0, content: { ...defaultHomepage.hero, imageUrl: "javascript:alert(1)" } })).status, 400);
  assert.equal((await put(sectionPath("hero"), { expectedRevision: 0, content: { ...defaultHomepage.hero, extra: "unsupported" } })).status, 400);
  const initialRace = await Promise.all([
    put(sectionPath("hero"), { expectedRevision: 0, content: { ...defaultHomepage.hero, title: "Hero A" } }),
    put(sectionPath("about"), { expectedRevision: 0, content: { ...defaultHomepage.about, title: "About B" } }),
  ]);
  assert.deepEqual(initialRace.map(result => result.status).sort(), [200, 409]);
  assert.equal(stored.revision, 1);
  const before = clone(stored.content);
  const update = await put(sectionPath("faq"), { expectedRevision: 1, content: { ...before.faq, items: [{ question: "Updated question?", answer: "Updated answer." }] } });
  assert.equal(update.status, 200);
  assert.equal(update.json.section, "faq");
  assert.equal(update.json.meta.revision, 2);
  assert.deepEqual(stored.content.hero, before.hero);
  assert.deepEqual(stored.content.about, before.about);
  assert.equal((await get()).json.data.faq.items[0].question, "Updated question?");
  assert.equal((await get()).json.meta, undefined);
  const race = await Promise.all([
    put(sectionPath("hero"), { expectedRevision: 2, content: { ...stored.content.hero, title: "Concurrent one" } }),
    put(sectionPath("about"), { expectedRevision: 2, content: { ...stored.content.about, title: "Concurrent two" } }),
  ]);
  assert.deepEqual(race.map(result => result.status).sort(), [200, 409]);
  assert.equal(stored.revision, 3);
  const legacy = await put("", { content: { ...stored.content, hero: { ...stored.content.hero, title: "Legacy update" } } });
  assert.equal(legacy.status, 200);
  assert.equal(legacy.json.data.hero.title, "Legacy update");
  assert.equal(legacy.json.meta.revision, 4);
  assert.equal((await put(sectionPath("faq"), { expectedRevision: 3, content: defaultHomepage.faq })).status, 409);
  assert.equal((await put("", { expectedRevision: 3, content: clone(defaultHomepage) })).status, 409);
  assert.equal((await put("", { expectedRevision: 4, content: clone(defaultHomepage) })).json.meta.revision, 5);
  assert.equal((await put("", { content: {} })).status, 400);
  const large = clone(defaultHomepage);
  large.faq.items = Array.from({ length: 20 }, (_, i) => ({ question: "Q" + i, answer: "x".repeat(3900) }));
  large.hero.description = "x".repeat(4000);
  large.about.description = "x".repeat(4000);
  assert.equal((await put("", { expectedRevision: 5, content: large })).status, 400);
  assert.equal(stored.revision, 5);
  // Older saved pages (without revision or new Figma labels) remain usable.
  stored = { _id: "public-homepage", content: clone(defaultHomepage), updatedBy: admin };
  delete stored.content.package.benefit;
  delete stored.content.package.fields.firstName;
  const old = await get("/admin", fullToken);
  assert.equal(old.json.meta.revision, 0);
  assert.equal(old.json.data.package.benefit, defaultHomepage.package.benefit);
  assert.equal(old.json.data.package.fields.firstName, defaultHomepage.package.fields.firstName);
  assert.equal((await put(sectionPath("about"), { expectedRevision: 0, content: defaultHomepage.about })).json.meta.revision, 1);
  console.log("PASS public/admin contracts, strict validation, RBAC, legacy compatibility, initial and existing revision races");

  const message = { firstName: "Example", lastName: "Customer", email: "alice@example.test", message: "Please arrange ritual (special)." };
  const submitted = await post(message);
  assert.equal(submitted.status, 201);
  assert.deepEqual(Object.keys(submitted.json.data), ["id"]);
  const enquiryId = submitted.json.data.id;
  assert.equal(enquiryRows[0].status, "PENDING");
  assert.equal(enquiryRows[0].name, "Example Customer");
  assert.equal(enquiryRows[0].details, message.message);
  const legacySubmit = await post({ name: "Legacy Customer", phone: "9876543210", details: "Custom ritual" });
  assert.equal(legacySubmit.status, 201);
  assert.equal((await post({ ...message, email: "invalid" })).status, 400);
  assert.equal((await post({ ...message, message: "a" })).status, 400);
  assert.equal((await post({ ...message, lastName: "" })).status, 400);
  assert.equal((await post(message)).status, 429);
  const oldEnquiryId = id();
  enquiryRows.push({ _id: oldEnquiryId, name: "Older record", phone: "9876543211", details: "legacy", email: "" });
  assert.equal((await get("/enquiries")).status, 401);
  assert.equal((await get("/enquiries", token(customer, "USER"))).status, 403);
  for (const query of ["?status=INVALID", "?page=0", "?limit=101", "?page=1&page=2", "?limit=1&limit=2", "?search=" + "a".repeat(101)]) {
    assert.equal((await get("/enquiries" + query, readToken)).status, 400);
  }
  const list = await get("/enquiries?status=PENDING&limit=1&page=2", readToken);
  assert.equal(list.status, 200);
  assert.equal(list.json.data.length, 1);
  assert.equal(list.json.total, 3);
  assert.equal(list.json.totalPages, 3);
  assert.equal(list.json.currentPage, 2);
  assert.equal(list.headers.get("cache-control"), "no-store");
  assert.equal((await get("/enquiries?search=" + encodeURIComponent("(special)"), readToken)).json.total, 1);
  assert.equal((await get("/enquiries?search=" + encodeURIComponent(".*"), readToken)).json.total, 0);
  assert.equal((await get("/enquiries?search=ALICE&status=PENDING", readToken)).json.total, 1);
  assert.equal((await get("/enquiries/" + enquiryId, readToken)).json.data.details, message.message);
  assert.equal((await get("/enquiries/" + oldEnquiryId, readToken)).json.data.status, "PENDING");
  assert.equal((await get("/enquiries/not-an-id", readToken)).status, 400);
  assert.equal((await get("/enquiries/" + id(), readToken)).status, 404);
  const statusPath = "/enquiries/" + enquiryId + "/status";
  assert.equal((await patch(statusPath, { expectedStatus: "PENDING", status: "ONGOING" }, readToken)).status, 403);
  assert.equal((await patch(statusPath, { expectedStatus: "PENDING", status: "ONGOING" }, statusToken)).status, 403);
  assert.equal((await patch(statusPath, { status: "ONGOING" })).status, 400);
  assert.equal((await patch(statusPath, { status: "REJECTED", expectedStatus: "PENDING" })).status, 400);
  const statusRace = await Promise.all([
    patch(statusPath, { expectedStatus: "PENDING", status: "ONGOING", note: "Follow-up started" }),
    patch(statusPath, { expectedStatus: "PENDING", status: "RESOLVED" }),
  ]);
  assert.deepEqual(statusRace.map(result => result.status).sort(), [200, 409]);
  const successful = statusRace.find(result => result.status === 200).json.data;
  assert.equal(successful.statusUpdatedBy, admin);
  assert.ok(successful.statusUpdatedAt);
  assert.equal((await get("/enquiries?status=PENDING", readToken)).json.total, 2);
  assert.equal((await get("/enquiries?status=" + successful.status, readToken)).json.total, 1);
  const rejected = await patch("/enquiries/" + oldEnquiryId + "/status", { expectedStatus: "PENDING", status: "REJECTED", note: "Duplicate enquiry" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.json.data.statusNote, "Duplicate enquiry");
  assert.equal((await patch("/enquiries/" + id() + "/status", { expectedStatus: "PENDING", status: "ONGOING" })).status, 404);
  assert.ok(audits.some(event => event.action === "admin.homepage.section.update" && event.outcome === "SUCCESS"));
  assert.ok(audits.some(event => event.action === "admin.homepage.enquiry.status" && event.outcome === "SUCCESS"));
  assert.ok(audits.some(event => event.action === "admin.homepage.enquiry.status" && event.outcome === "DENIED"));
  assert.ok(!JSON.stringify(audits).includes("alice@example.test"));
  console.log("PASS enquiry submission/rate limit, legacy records, filters/literal search/pagination, RBAC, status conflict and audit events");
} finally {
  await new Promise(resolve => server.close(resolve));
}
