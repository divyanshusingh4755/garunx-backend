import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
const u1 = "111111111111111111111111",
  u2 = "222222222222222222222222",
  u3 = "333333333333333333333333",
  c1 = "444444444444444444444444",
  c2 = "555555555555555555555555",
  rewardId = "666666666666666666666666",
  pub = "777777777777777777777777";
let users, coupons, reward, prefs, queued, notifications, paid, templateActive;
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
const matches = (doc, f) => Object.entries(f).every(([k, v]) => doc[k] === v);
globalThis.__promoMock = {
  user: (f) => query(() => users.find((u) => matches(u, f))),
  coupon: (id) => query(() => coupons[id]),
  reward: () => query(() => reward),
  pref: (f) => query(() => prefs[f.userId]),
  booking: (f) => query(() => paid.has(f.userId)),
  template: () => query(() => templateActive),
  notify: async (n) => {
    notifications.push(n);
    return { created: true };
  },
  upsert: async (f, u) => {
    if (queued.has(f.eventId)) return { upsertedCount: 0 };
    queued.set(f.eventId, u.$setOnInsert);
    return { upsertedCount: 1 };
  },
};
const mocked = {
  mongoose:
    'export const Types={ObjectId:{isValid:x=>typeof x==="string"&&/^[a-f0-9]{24}$/i.test(x)}};',
  "../types/rbac.js": 'export const Role={USER:"USER",ADMIN:"ADMIN",COORDINATOR:"COORDINATOR"};',
  "../models/user.model.js":
    "export const User={findOne:(...a)=>globalThis.__promoMock.user(...a),exists:(...a)=>globalThis.__promoMock.user(...a)};",
  "../models/coupon.model.js":
    "export const Coupon={findById:(...a)=>globalThis.__promoMock.coupon(...a)};",
  "../models/referralreward.model.js":
    "export const ReferralReward={findById:(...a)=>globalThis.__promoMock.reward(...a)};",
  "../models/notification-preference.model.js":
    "export const NotificationPreference={findOne:(...a)=>globalThis.__promoMock.pref(...a)};",
  "../models/notification-template.model.js":
    "export const NotificationTemplate={exists:(...a)=>globalThis.__promoMock.template(...a)};",
  "../models/booking.model.js":
    "export const Booking={exists:(...a)=>globalThis.__promoMock.booking(...a)};",
  "../models/outbox-event.model.js":
    "export const OutboxEvent={updateOne:(...a)=>globalThis.__promoMock.upsert(...a)};",
  "./notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__promoMock.notify(...a)};",
  "../services/notification.service.js":
    "export const NotificationService={createFromTemplate:(...a)=>globalThis.__promoMock.notify(...a)};",
  "../services/booking-email.service.js": "export const BookingEmailService={};",
};
const hook = registerHooks({
  resolve(s, c, n) {
    if (s in mocked)
      return { url: "data:text/javascript," + encodeURIComponent(mocked[s]), shortCircuit: true };
    if (
      s.endsWith(".js") &&
      /promotionEmail|promotion-(email|notification|campaign)|domain-events|httpError/.test(s)
    )
      return n(s.replace(/\.js$/, ".ts"), c);
    return n(s, c);
  },
});
const { NotificationEventHandler } = await import("../src/events/notification-event.handler.ts");
const { PromotionCampaignService } = await import("../src/services/promotion-campaign.service.ts");
const { authorizedPromotionEmail } =
  await import("../src/services/promotion-email-access.service.ts");
const { couponEmailCurrent, couponEmailContent, promotionalEmailAllowed } =
  await import("../src/utils/promotionEmail.ts");
const { renderEmail } = await import("../src/utils/emailLayout.ts");
const pref = (c) => ({
  promotionalEmailConsent: c,
  categories: { promotional: true },
  channels: { email: true },
});
function reset() {
  users = [u1, u2, u3].map((id, i) => ({
    _id: id,
    role: "USER",
    isActive: true,
    isOtpVerified: true,
    email: i + "@example.test",
  }));
  const coupon = (id, user, amount) => ({
    _id: id,
    name: "Coupon",
    couponCode: "CODE-" + id.slice(0, 1),
    applicableOn: user ? "REFERRAL" : "ALL",
    assignedUserId: user,
    discount: amount,
    discountType: "FIXED",
    usageLimit: 1,
    usedCount: 0,
    minOrderAmount: 0,
    isFirstOrderOnly: false,
    isActive: true,
  });
  coupons = {
    [c1]: coupon(c1, u1, 200),
    [c2]: coupon(c2, u2, 100),
    [pub]: { ...coupon(pub, null, 25), usageLimit: 0 },
  };
  reward = {
    _id: rewardId,
    status: "AWARDED",
    referrerUserId: u1,
    referredUserId: u2,
    referrerCouponId: c1,
    referredCouponId: c2,
    referrerRewardAmount: 200,
    referredRewardAmount: 100,
  };
  prefs = {
    [u1]: pref(true),
    [u2]: pref(false),
    [u3]: { categories: { promotional: true }, channels: { email: true } },
  };
  notifications = [];
  queued = new Map();
  paid = new Set();
  templateActive = true;
}
const rewardEvent = () => ({
  eventType: "REFERRAL.REWARD_AWARDED",
  eventId: "REFERRAL.REWARD_AWARDED:" + rewardId,
  aggregateId: rewardId,
  payload: { rewardId, amount: 999, referrerEmail: "secret" },
});
const assignment = (id, user, code = "REFERRAL_COUPON_ASSIGNED") => ({
  eventType: "COUPON.ASSIGNED",
  eventId: "COUPON.ASSIGNED:" + id + ":" + user + ":123",
  aggregateId: id,
  payload: { couponId: id, recipientId: user, templateCode: code },
});
const campaign = (id, user) => ({
  eventType: "COUPON.PROMOTION_REQUESTED",
  eventId: "COUPON.PROMOTION_REQUESTED:" + id + ":" + user,
  aggregateId: id,
  payload: { couponId: id, recipientId: user },
});
test("default legacy promotional preference is not opt-in; all 3 switches must be enabled", () => {
  assert.equal(promotionalEmailAllowed(null), false);
  assert.equal(
    promotionalEmailAllowed({ categories: { promotional: true }, channels: { email: true } }),
    false,
  );
  assert.equal(promotionalEmailAllowed(pref(true)), true);
  const p = pref(true);
  p.categories.promotional = false;
  assert.equal(promotionalEmailAllowed(p), false);
  p.categories.promotional = true;
  p.channels.email = false;
  assert.equal(promotionalEmailAllowed(p), false);
});
test("reward event sends one notification per actual awarded coupon, email only for consent; no reward duplication", async () => {
  reset();
  await NotificationEventHandler.handle(rewardEvent());
  await NotificationEventHandler.handle(rewardEvent());
  assert.equal(notifications.length, 4);
  assert.deepEqual(
    notifications
      .slice(0, 2)
      .map((n) => [n.recipientId, n.channels.email, n.variables.discountText]),
    [
      [u1, true, "₹200"],
      [u2, false, "₹100"],
    ],
  );
  assert.equal(notifications[0].dedupeKey, notifications[2].dedupeKey);
  assert.equal(notifications[1].dedupeKey, notifications[3].dedupeKey);
  assert.ok(notifications.every((n) => n.channels.push && n.channels.inApp));
  assert.doesNotMatch(JSON.stringify(notifications), /secret|999/);
});
test("reward mismatched coupon or owner rejected; non-awarded reward skipped", async () => {
  reset();
  coupons[c1].discount = 999;
  coupons[c2].assignedUserId = u3;
  await NotificationEventHandler.handle(rewardEvent());
  assert.equal(notifications.length, 0);
  reset();
  reward.status = "PENDING";
  await NotificationEventHandler.handle(rewardEvent());
  assert.equal(notifications.length, 0);
});
test("manual assignment chooses current owner, template code and legacy dedupe; stale recipient skipped", async () => {
  reset();
  await NotificationEventHandler.handle(assignment(c1, u1));
  assert.equal(notifications[0].dedupeKey, "COUPON:REFERRAL_ASSIGNED:" + c1 + ":" + u1 + ":123");
  coupons[c1].assignedUserId = u2;
  await NotificationEventHandler.handle(assignment(c1, u1));
  assert.equal(notifications.length, 1);
  coupons[c1].applicableOn = "SERVICE";
  await NotificationEventHandler.handle(assignment(c1, u2, "COUPON_ASSIGNED"));
  assert.equal(notifications[1].templateCode, "COUPON_ASSIGNED");
});
test("worker eligibility rechecks current owner, expiry, exhausted usage, consent, template and address", async () => {
  reset();
  const code = "REFERRAL_COUPON_ASSIGNED",
    check = () => authorizedPromotionEmail(code, c1, u1, "USER", users[0].email);
  assert.ok(await check());
  prefs[u1].promotionalEmailConsent = false;
  assert.equal(await check(), null);
  prefs[u1] = pref(true);
  coupons[c1].usedCount = 1;
  assert.equal(await check(), null);
  coupons[c1].usedCount = 0;
  coupons[c1].validTill = new Date(0);
  assert.equal(await check(), null);
  coupons[c1].validTill = undefined;
  coupons[c1].assignedUserId = u2;
  assert.equal(await check(), null);
  coupons[c1].assignedUserId = u1;
  templateActive = false;
  assert.equal(await check(), null);
  templateActive = true;
  assert.equal(await authorizedPromotionEmail(code, c1, u1, "USER", "old@example.test"), null);
  users[0].isActive = false;
  assert.equal(await check(), null);
});
test("public coupon must be unassigned, currently active; first-order check and future assigned validity", async () => {
  reset();
  const c = coupons[pub];
  c.validFrom = new Date(Date.now() + 3600000);
  assert.equal(couponEmailCurrent("PUBLIC_COUPON_PROMOTION", c, u1), false);
  c.validFrom = undefined;
  c.assignedUserId = u1;
  assert.equal(couponEmailCurrent("PUBLIC_COUPON_PROMOTION", c, u1), false);
  c.assignedUserId = null;
  c.isFirstOrderOnly = true;
  paid.add(u1);
  assert.equal(
    await authorizedPromotionEmail("PUBLIC_COUPON_PROMOTION", pub, u1, "USER", users[0].email),
    null,
  );
  coupons[c1].validFrom = new Date(Date.now() + 3600000);
  assert.ok(couponEmailCurrent("REFERRAL_COUPON_ASSIGNED", coupons[c1], u1));
});
test("explicit campaign bounded recipient set, dedupe, consent and email-only delivery", async () => {
  reset();
  let r = await PromotionCampaignService.queueCouponPromotion(pub, [u1, u2, u3, u1]);
  assert.deepEqual(r, { requested: 3, queued: 1, alreadyQueued: 0, skipped: 2 });
  r = await PromotionCampaignService.queueCouponPromotion(pub, [u1]);
  assert.equal(r.alreadyQueued, 1);
  assert.equal(queued.size, 1);
  const event = [...queued.values()][0];
  assert.deepEqual(event.payload, { couponId: pub, recipientId: u1 });
  await NotificationEventHandler.handle(event);
  assert.deepEqual(notifications[0].channels, { email: true, push: false, inApp: false });
  prefs[u1].promotionalEmailConsent = false;
  await NotificationEventHandler.handle(campaign(pub, u1));
  assert.equal(notifications.length, 1);
  await assert.rejects(
    () => PromotionCampaignService.queueCouponPromotion(c1, [u1]),
    /not an available public offer/,
  );
  await assert.rejects(
    () => PromotionCampaignService.queueCouponPromotion(pub, Array(101).fill(u1)),
    /Select 1 to 100/,
  );
});
test("safe branded content has correct restrictions and preference instructions, never arbitrary HTML", () => {
  reset();
  const c = coupons[c1];
  c.name = "<script>bad</script>";
  c.minOrderAmount = 500;
  c.validTill = new Date("2030-01-01T00:00:00Z");
  c.isFirstOrderOnly = true;
  const body = couponEmailContent("REFERRAL_COUPON_ASSIGNED", c);
  const rendered = renderEmail(body);
  assert.ok(rendered.text.includes("₹200"));
  assert.ok(rendered.text.includes("Minimum order: ₹500"));
  assert.ok(rendered.text.includes("2030-01-01"));
  assert.ok(rendered.text.includes("turn off Promotional"));
  assert.doesNotMatch(rendered.html, /<script>/);
});
test("invalid event identity rejected, transactional write wiring and seed preserve consent defaults", async () => {
  reset();
  const e = rewardEvent();
  e.eventId = "wrong";
  await assert.rejects(() => NotificationEventHandler.handle(e), /Invalid/);
  const referral = readFileSync(
    new URL("../src/services/referralreward.service.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    referral,
    /ReferralReward.create[\s\S]*?OutboxService.createEvent\([\s\S]*?REFERRAL_REWARD_AWARDED[\s\S]*?session/,
  );
  assert.doesNotMatch(referral, /createdReferrerCoupon/);
  const manual = readFileSync(
    new URL("../src/services/coupon.service.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    manual,
    /connection.transaction[\s\S]*?coupon.save\(\{ session \}\)[\s\S]*?COUPON_ASSIGNED/,
  );
  const model = readFileSync(
    new URL("../src/models/notification-preference.model.ts", import.meta.url),
    "utf8",
  );
  assert.match(model, /promotionalEmailConsent: \{ type: Boolean, default: false \}/);
  const seed = readFileSync(
    new URL("../src/scripts/seed-promotion-email-phase8.js", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(seed, /promotionalEmailConsent: true/);
});
test.after(() => hook.deregister());
