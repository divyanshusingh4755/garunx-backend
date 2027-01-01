import { User } from "../models/user.model.js";

// Only used by permission-protected admin controllers. Keep stored references intact.
export function referenceId(value: unknown): string | undefined {
  if (!value) return undefined;
  const candidate = typeof value === "object" && "_id" in value ? value._id : value;
  const id = String(candidate ?? "");
  return /^[a-f0-9]{24}$/i.test(id) ? id.toLowerCase() : undefined;
}

export async function adminDisplayNames(references: unknown[]): Promise<Record<string, string>> {
  const ids = [...new Set(references.map(referenceId).filter((id): id is string => !!id))];
  if (!ids.length) return {};
  try {
    const users = await User.find({ _id: { $in: ids } }).select("_id fullName").lean();
    return Object.fromEntries(users.filter(u => typeof u.fullName === "string" && u.fullName.trim())
      .map(u => [String(u._id), (u.fullName ?? "").trim()]));
  } catch (error) {
    // Name enrichment must not fail a read or report a committed mutation as failed.
    console.error("Admin display name lookup failed", error);
    return {};
  }
}

export async function enrichPolicyActors<T extends { reviewedBy?: unknown; publishedBy?: unknown }>(policies: T[]) {
  const names = await adminDisplayNames(policies.flatMap(p => [p.reviewedBy, p.publishedBy]));
  return policies.map(p => ({
    ...p,
    reviewedByName: names[referenceId(p.reviewedBy) ?? ""] ?? null,
    publishedByName: names[referenceId(p.publishedBy) ?? ""] ?? null,
  }));
}
