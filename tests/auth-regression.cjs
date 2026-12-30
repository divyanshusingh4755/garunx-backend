// Isolated source-level tests: real service/controller code, mocked JWT and persistence.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const ts = require("typescript");
const root = path.join(__dirname, "..");
function load(file, deps) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  vm.runInThisContext("(function(require,exports,process){" + js + "\n})")(
    (name) => deps[name] ?? {},
    exports,
    { env: { JWT_REFRESH_SECRET: "test-refresh", JWT_ACCESS_SECRET: "test-access" } },
  );
  return exports;
}
const uid = "123456789012345678901234";
const digest = (t) => crypto.createHash("sha256").update(t).digest("hex");
function fixture() {
  let row = {
    _id: "s",
    refreshToken: "sha256:" + digest("old"),
    expiresAt: new Date(Date.now() + 60000),
  };
  let deletes = 0,
    alerts = 0,
    seq = 0;
  class JwtError extends Error {}
  const jwt = {
    verify(t) {
      if (t === "invalid") throw new JwtError("bad");
      return { userId: uid, familyId: "family" };
    },
    sign() {
      return "new" + ++seq;
    },
    JsonWebTokenError: JwtError,
  };
  const Session = {
    findOne: async () => row && { ...row },
    updateOne: async (q, u) => {
      if (!row || row.refreshToken !== q.refreshToken) return { modifiedCount: 0 };
      Object.assign(row, u.$set);
      return { modifiedCount: 1 };
    },
    deleteOne: async (q) => {
      if (!row) return { deletedCount: 0 };
      if (q.refreshToken?.$in && !q.refreshToken.$in.includes(row.refreshToken))
        return { deletedCount: 0 };
      if (typeof q.refreshToken === "string" && q.refreshToken !== row.refreshToken)
        return { deletedCount: 0 };
      row = null;
      deletes++;
      return { deletedCount: 1 };
    },
    deleteMany: async () => {
      deletes++;
    },
  };
  const user = { _id: uid, role: "ADMIN", isActive: true };
  const svc = load("src/services/auth.service.ts", {
    crypto: crypto,
    jsonwebtoken: jwt,
    "../models/session.model.js": { Session },
    "../models/user.model.js": {
      User: { findById: () => Object.assign(Promise.resolve(user), { select: async () => user }) },
    },
    "./audit-log.service.js": { AuditLogService: { record: async () => {} } },
    "./notification.service.js": {
      NotificationService: {
        createFromTemplate: async () => {
          alerts++;
        },
      },
    },
  });
  return {
    svc,
    Session,
    get row() {
      return row;
    },
    get deletes() {
      return deletes;
    },
    get alerts() {
      return alerts;
    },
  };
}
test("rotation stores digest; immediate duplicate rejected without revocation", async () => {
  const f = fixture();
  const r = await f.svc.default.refreshAccesToken("old", "test");
  assert.equal(f.row.refreshToken, "sha256:" + digest(r.refreshToken));
  await assert.rejects(f.svc.default.refreshAccesToken("old", "test"), { statusCode: 409 });
  assert.equal(f.deletes, 0);
});
test("concurrent rotation has one winner", async () => {
  const f = fixture();
  const r = await Promise.allSettled(
    [1, 2].map(() => f.svc.default.refreshAccesToken("old", "test")),
  );
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(r.find((x) => x.status === "rejected").reason.statusCode, 409);
});
test("older reuse revokes family and notifies", async () => {
  const f = fixture();
  await f.svc.default.refreshAccesToken("old", "test");
  f.row.rotatedAt = new Date(Date.now() - 6000);
  await assert.rejects(f.svc.default.refreshAccesToken("old", "test"), { statusCode: 403 });
  assert.equal(f.deletes, 1);
  assert.equal(f.alerts, 1);
});
test("stale token cannot authorize global logout", async () => {
  const f = fixture();
  await f.svc.default.refreshAccesToken("old", "test");
  await f.svc.default.logoutUser("old", true);
  assert.equal(f.deletes, 0);
});
test("controller preserves credentials on database outage and returns sanitized 503", async () => {
  const f = fixture();
  f.Session.findOne = async () => {
    throw Error("private database detail");
  };
  const c = load("src/controllers/auth.controllers.ts", {
    "../services/auth.service.js": { __esModule: true, ...f.svc },
    "../utils/clientIp.js": { getClientIp: () => ({ userAgent: "test" }) },
  });
  const res = {
    setHeader() {},
    status(n) {
      this.code = n;
      return this;
    },
    json(v) {
      this.body = v;
      return this;
    },
    clearCookie() {
      throw Error("must not clear");
    },
  };
  await c.refreshToken({ body: { refreshToken: "old" } }, res);
  assert.equal(res.code, 503);
  assert.doesNotMatch(res.body.message, /private/);
});
