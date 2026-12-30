// Node 22.18+ / 24: node --test tests/email-phase1.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateOtp,
  otpDigest,
  generateGrant,
  grantDigest,
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
} from "../src/utils/emailOtp.ts";
import { renderEmail } from "../src/utils/emailLayout.ts";

process.env.EMAIL_OTP_SECRET = "unit-test-secret-only-32-bytes-minimum";

test("six-digit OTPs include leading zeroes and are randomly generated", () => {
  const codes = Array.from({ length: 100 }, generateOtp);
  assert.ok(codes.every((code) => /^\d{6}$/.test(code)));
  assert.ok(new Set(codes).size > 90);
  assert.equal(OTP_TTL_MS, 900000);
  assert.equal(OTP_MAX_ATTEMPTS, 5);
});

test("OTP HMAC is scoped by purpose, email and role", () => {
  const digest = otpDigest("register", "person@example.com", "USER", "001234");
  assert.match(digest, /^register:v1:[a-f0-9]{64}$/);
  assert.equal(digest, otpDigest("register", "PERSON@example.com", "USER", "001234"));
  assert.notEqual(digest, otpDigest("reset", "person@example.com", "USER", "001234"));
  assert.notEqual(digest, otpDigest("register", "person@example.com", "ADMIN", "001234"));
  assert.notEqual(digest, otpDigest("register", "other@example.com", "USER", "001234"));
  assert.throws(() => otpDigest("register", "person@example.com", "USER", "123abc"));
});

test("missing OTP secret fails closed", () => {
  const backup = process.env.EMAIL_OTP_SECRET;
  delete process.env.EMAIL_OTP_SECRET;
  try {
    assert.throws(() => otpDigest("reset", "a@example.com", "USER", "123456"), /not configured/);
  } finally {
    process.env.EMAIL_OTP_SECRET = backup;
  }
});

test("profile and reset credentials are independent and validated", () => {
  const token = generateGrant();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.notEqual(token, generateGrant());
  assert.notEqual(grantDigest("profile", token), grantDigest("reset", token));
  assert.throws(() => grantDigest("reset", "123456"));
});

test("branded HTML escapes dynamic data and provides plaintext", () => {
  const result = renderEmail({
    title: "<script>bad</script>",
    paragraphs: ['<img src=x onerror="bad"> & text'],
    code: "001234",
  });
  assert.ok(result.html.includes("GarunX"));
  assert.ok(result.html.includes("&lt;script&gt;"));
  assert.ok(!result.html.includes("<img src=x"));
  assert.ok(result.html.includes("001234"));
  assert.ok(result.text.includes("001234"));
});
