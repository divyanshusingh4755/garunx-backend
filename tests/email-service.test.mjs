// Node 24; uses a mock transport. No SMTP, DB or installed backend packages required.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const auditEvents = [];
globalThis.__testAuditEvents = auditEvents;
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith("email-delivery-audit.service.js"))
      return {
        url:
          "data:text/javascript," +
          encodeURIComponent(
            "export async function beginDirectEmail(kind){globalThis.__testAuditEvents.push({kind});return {id:1}};export async function finishDirectEmail(log,accepted,code){globalThis.__testAuditEvents.push({accepted,code})}",
          ),
        shortCircuit: true,
      };
    if (specifier === "nodemailer")
      return {
        url:
          "data:text/javascript," +
          encodeURIComponent(
            "export default {createTransport: (...args) => globalThis.__emailMock(...args)}",
          ),
        shortCircuit: true,
      };
    if (
      ["./emailLayout.js", "./emailAuditContext.js", "./emailAuditPolicy.js"].includes(specifier) &&
      context.parentURL?.endsWith("/sendEmail.ts")
    ) {
      return nextResolve(specifier.replace(/\.js$/, ".ts"), context);
    }
    return nextResolve(specifier, context);
  },
});
const { EmailService, EmailDeliveryError } = await import("../src/utils/sendEmail.ts");
const { emailAuditContext } = await import("../src/utils/emailAuditContext.ts");

test("missing SMTP config fails closed; TLS, external send, legacy send, and sanitized failure", async () => {
  delete process.env.SMTP_HOST;
  await assert.rejects(EmailService.verify(), EmailDeliveryError);
  Object.assign(process.env, {
    SMTP_HOST: "smtp.example.test",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: "sender@example.test",
    SMTP_PASS: "fake-secret",
  });
  let options,
    message,
    failed = false,
    verified = false;
  globalThis.__emailMock = (config) => {
    options = config;
    return {
      verify: async () => {
        verified = true;
      },
      sendMail: async (mail) => {
        message = mail;
        if (failed === "reject") return { accepted: [], rejected: [mail.to] };
        if (failed) throw new Error("secret SMTP response 001234 fake-secret");
        return { messageId: "mock-1", accepted: [mail.to], rejected: [] };
      },
    };
  };
  await EmailService.verify();
  assert.equal(verified, true);
  assert.equal(options.requireTLS, true);
  assert.equal(options.tls.rejectUnauthorized, true);
  assert.equal(options.debug, false);
  const result = await EmailService.sendOtp("external@example.test", "001234", "reset", "USER");
  assert.equal(result.messageId, "mock-1");
  assert.match(message.html, /001234/);
  assert.match(message.text, /001234/);
  assert.equal(message.to, "external@example.test");
  assert.deepEqual(auditEvents.slice(-2), [
    { kind: "OTP_RESET" },
    { accepted: true, code: undefined },
  ]);
  const previous = auditEvents.length;
  const ctx = {
    onAccepted: async (time) => {
      assert.ok(time instanceof Date);
    },
  };
  await emailAuditContext.run(ctx, () =>
    EmailService.sendExternalEmail("another@example.test", "Queued", {
      title: "Queued",
      paragraphs: ["Message"],
    }),
  );
  assert.ok(ctx.acceptedAt instanceof Date);
  assert.equal(auditEvents.length, previous);
  await EmailService.sendEmail({
    to: "external@example.test",
    subject: "Notification",
    html: "<p>Existing template</p>",
  });
  assert.equal(message.html, "<p>Existing template</p>");
  await assert.rejects(
    EmailService.sendEmail({
      to: "a@example.test,b@example.test",
      subject: "Notice",
      html: "Hello",
    }),
    /recipient/,
  );
  failed = "reject";
  await assert.rejects(
    EmailService.sendOtp("external@example.test", "001234", "reset", "USER"),
    EmailDeliveryError,
  );
  assert.equal(auditEvents.at(-1).code, "SMTP_REJECTED");
  failed = true;
  await assert.rejects(
    EmailService.sendOtp("external@example.test", "001234", "reset", "USER"),
    (error) => error.statusCode === 503 && !/001234|fake-secret/.test(error.message),
  );
  assert.doesNotMatch(JSON.stringify(auditEvents), /001234|fake-secret|external@example.test/);
  hook.deregister();
});
