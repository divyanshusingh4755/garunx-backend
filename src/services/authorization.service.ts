import { AuthorizationCacheService } from "./authorization-cache.service.js";
import { User } from "../models/user.model.js";
import { AuthorizationPolicy } from "../models/authorization-policy.model.js";
import { CAPABILITIES, isCapability, isProtectedCapability } from "../config/rbac-capabilities.js";
import { Role } from "../types/rbac.js";

type AccessRole = {
  key: string;
  name: string;
  isActive: boolean;
  isSystem: boolean;
  permissions: { key: string; isActive: boolean }[];
};
export type Policy = {
  capability: string;
  requiredPermissions: string[];
  matchType: string;
  isActive: boolean;
};
export function evaluatePolicy(policy: Policy, permissions: Set<string>): boolean {
  if (!policy.isActive || !policy.requiredPermissions.length) return false;
  if (policy.matchType === "ALL")
    return policy.requiredPermissions.every((p) => permissions.has(p));
  if (policy.matchType === "ANY") return policy.requiredPermissions.some((p) => permissions.has(p));
  return false;
}
export const defaultPolicy = (capability: string): Policy => ({
  capability,
  requiredPermissions: [capability],
  matchType: "ALL",
  isActive: true,
});
export class AuthorizationService {
  // Read live state for enforcement; no stale Redis grants after revocation.
  static async resolve(userId: string) {
    const user = await User.findById(userId)
      .select("role isActive rbacRoles")
      .populate({
        path: "rbacRoles",
        match: { isActive: true },
        select: "key name isActive isSystem permissions",
        populate: { path: "permissions", match: { isActive: true }, select: "key isActive" },
      })
      .lean();
    if (!user || !user.isActive || user.role !== Role.ADMIN) return null;
    const roles = (user.rbacRoles as unknown as AccessRole[]).filter((r) => r && r.isActive);
    const permissions = new Set(
      roles.flatMap((r) => (r.permissions || []).filter((p) => p && p.isActive).map((p) => p.key)),
    );
    return {
      userId,
      role: Role.ADMIN,
      roles: roles.map(({ key, name }) => ({ key, name })),
      permissions,
      isSuperAdmin: roles.some((r) => r.isSystem && r.key === "SUPER_ADMIN"),
    };
  }
  static async allows(
    access: NonNullable<Awaited<ReturnType<typeof AuthorizationService.resolve>>>,
    capability: string,
  ) {
    if (!isCapability(capability)) return false;
    if (access.isSuperAdmin) return true;
    if (isProtectedCapability(capability)) return false;
    const policy = await AuthorizationPolicy.findOne({ capability }).lean();
    return evaluatePolicy(policy ?? defaultPolicy(capability), access.permissions);
  }
  static async effective(userId: string) {
    const access = await this.resolve(userId);
    if (!access) return null;
    const policies = await AuthorizationPolicy.find({ capability: { $in: CAPABILITIES } }).lean();
    const byKey = new Map(policies.map((p) => [p.capability, p]));
    const capabilities = CAPABILITIES.filter(
      (c) =>
        access.isSuperAdmin ||
        (!isProtectedCapability(c) &&
          evaluatePolicy(byKey.get(c) ?? defaultPolicy(c), access.permissions)),
    );
    const effective = { ...access, permissions: [...access.permissions].sort(), capabilities };
    AuthorizationCacheService.observe(effective);
    return effective;
  }
}
