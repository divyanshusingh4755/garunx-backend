import type { Model } from "mongoose";
interface RelatedUserSortOptions<T> {
  model: Model<T>;
  filter: Record<string, unknown>;
  userField: "requesterId" | "reviewerId";
  sortOrder: "asc" | "desc";
  skip: number;
  limit: number;
}
export declare function sortByRelatedUser<T>({
  model,
  filter,
  userField,
  sortOrder,
  skip,
  limit,
}: RelatedUserSortOptions<T>): Promise<unknown[]>;
export {};
//# sourceMappingURL=sortByRelatedUser.d.ts.map
