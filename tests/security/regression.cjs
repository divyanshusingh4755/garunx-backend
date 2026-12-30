// Run from backend root: node --test tests/security/regression.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const read = (p) => fs.readFileSync(path.join(root, "src", p), "utf8");
const ts = require("typescript");
const vm = require("node:vm");
function load(p, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(read(p), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (k) => {
      if (!(k in imports)) throw Error(k);
      return imports[k];
    },
  });
  return exports;
}
const caps = load("config/rbac-capabilities.ts");
const roles = { Role: { ADMIN: "ADMIN" } };
const policies = { AuthorizationPolicy: { findOne: () => ({ lean: async () => null }) } };
const auth = load("services/authorization.service.ts", {
  "../models/user.model.js": {},
  "../models/authorization-policy.model.js": policies,
  "../config/rbac-capabilities.js": caps,
  "../types/rbac.js": roles,
});
for (const [match, active, required, granted, expected] of [
  ["ANY", true, ["a", "b"], ["b"], true],
  ["ALL", true, ["a", "b"], ["b"], false],
  ["ALL", true, ["a", "b"], ["a", "b"], true],
  ["ANY", false, ["a"], ["a"], false],
  ["ALL", true, [], [], false],
  ["INVALID", true, ["a"], ["a"], false],
])
  test(`policy ${JSON.stringify([match, active, required, granted])}`, () =>
    assert.equal(
      auth.evaluatePolicy(
        { matchType: match, isActive: active, requiredPermissions: required },
        new Set(granted),
      ),
      expected,
    ));
test("protected and unknown capabilities denied", async () => {
  assert.equal(
    await auth.AuthorizationService.allows(
      { isSuperAdmin: false, permissions: new Set(["rbac.manage"]) },
      "rbac.manage",
    ),
    false,
  );
  assert.equal(
    await auth.AuthorizationService.allows(
      { isSuperAdmin: true, permissions: new Set() },
      "unknown.capability",
    ),
    false,
  );
  assert.equal(
    await auth.AuthorizationService.allows(
      { isSuperAdmin: true, permissions: new Set() },
      "rbac.manage",
    ),
    true,
  );
});
test("default policy grants only matching permission", async () => {
  for (const granted of [[], ["booking.read"]])
    assert.equal(
      await auth.AuthorizationService.allows(
        { isSuperAdmin: false, permissions: new Set(granted) },
        "booking.read",
      ),
      granted.length > 0,
    );
});
const routeCases = [
  ["rbac", "put", "/menus", "rbac.manage"],
  ["rbac", "put", "/policies/:capability", "rbac.manage"],
  ["rbac", "put", "/users/:userId/roles", "rbac.manage"],
  ["cart", "post", "/export", "cart.export"],
  ["booking", "get", "/stats", "booking.read"],
  ["booking", "post", "/:bookingId/refund", "booking.refund"],
  ["withdrawal", "patch", "/admin/:withdrawalRequestId/paid", "wallet.withdrawal.complete"],
  ["family-tree", "get", "/admin/trees", "family_tree.read_any"],
];
for (const [file, method, url, cap] of routeCases)
  test(`${method} ${file}${url} guard`, () => {
    const line = read(`routes/${file}.routes.ts`)
      .split("\n")
      .find((l) => l.includes(`router.${method}("${url}"`));
    assert.ok(line, "route missing");
    assert.ok(line.includes(`Permission("${cap}")`), "capability missing");
    assert.ok(caps.isCapability(cap));
  });
test("refund controller forwards idempotency key", () =>
  assert.match(read("controllers/booking.controllers.ts"), /req\.get\("Idempotency-Key"\)/));
test("upload routes retain authorization before upload", () => {
  for (const url of ["upload-single", "upload-multiple"]) {
    const line = read("routes/auth.routes.ts")
      .split("\n")
      .find((l) => l.includes(`router.post("/${url}"`));
    assert.match(line, /uploadLimiter, optionalAuthenticate, authorizeUpload, upload\./);
  }
});
test("all literal route capability checks registered", () => {
  for (const f of fs.readdirSync(path.join(root, "src/routes")).filter((f) => f.endsWith(".ts")))
    for (const m of read("routes/" + f).matchAll(
      /require(?:Admin)?Permission\(["']([^"']+)["']\)/g,
    ))
      assert.ok(caps.isCapability(m[1]), `${f}: ${m[1]}`);
});
