import type { PipelineStage } from "mongoose";
import { Service } from "../models/service.model.js";
import { Package } from "../models/package.model.js";
import { Tier } from "../models/tier.model.js";
import { Location } from "../models/location.model.js";
import { City } from "../models/city.model.js";
import { State } from "../models/state.model.js";
import { Booking } from "../models/booking.model.js";
import { User } from "../models/user.model.js";
import { Role } from "../types/rbac.js";
import { ApprovalStatus } from "../types/enums.js";

const TIMEOUT = 10000;
const LIMIT = 10;
const resources = [
  { key: "services", permission: "service.read", model: Service, demand: "serviceDemand", field: "serviceId" },
  { key: "packages", permission: "package.read", model: Package, demand: "packageDemand", field: "packageId" },
  { key: "tiers", permission: "tier.read", model: Tier, demand: "tierDemand", field: "tier.tierId" },
  { key: "locations", permission: "location.read", model: Location, demand: "locationDemand", field: "location.locationId" },
  { key: "cities", permission: "city.read", model: City, demand: "cityDemand", field: "cityId" },
  { key: "states", permission: "state.read", model: State, demand: "stateDemand", field: "stateId" },
] as const;

export const CATALOGUE_CAPABILITIES = resources.map(resource => resource.permission);

type Section = { status: "success"; data: unknown } | { status: "error"; data: null };

async function section(key: string, work: () => Promise<unknown>): Promise<[string, Section]> {
  try {
    return [key, { status: "success", data: await work() }];
  } catch (error) {
    console.error("Dashboard catalogue section failed:", key, error);
    return [key, { status: "error", data: null }];
  }
}

async function countRecords(model: typeof resources[number]["model"]) {
  // All six current catalogue schemas have isActive; none use soft deletion.
  const rows = await model.aggregate<{ total: number; active: number }>([
    { $group: { _id: null, total: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ["$isActive", true] }, 1, 0] } } } },
  ]).option({ maxTimeMS: TIMEOUT });
  const total = rows[0]?.total ?? 0;
  const active = rows[0]?.active ?? 0;
  return { total, active, inactive: total - active };
}

function rankedLookup(collection: string, activeOnly = false): PipelineStage[] {
  return [
    { $lookup: { from: collection, localField: "_id", foreignField: "_id", as: "record" } },
    { $unwind: "$record" },
    ...(activeOnly ? [{ $match: { "record.isActive": true } }] : []),
    { $sort: { count: -1, "record.name": 1, _id: 1 } },
    { $limit: LIMIT },
    { $project: { _id: 0, id: { $toString: "$_id" }, name: "$record.name", count: 1 } },
  ];
}

async function rankDemand(resource: typeof resources[number]) {
  const pipeline: PipelineStage[] = [
    { $match: { isDeleted: false } },
    { $unwind: "$entries" },
  ];
  if (resource.key === "packages") {
    pipeline.push(
      { $match: { "entries.entryType": "PACKAGE" } },
      { $project: { resourceId: "$entries.packageConfiguration.packageId" } },
    );
  } else {
    // Count a booking once for each distinct service/tier/location represented,
    // including selected and add-on services in package entries.
    pipeline.push(
      { $project: { configurations: {
        $cond: [
          { $eq: ["$entries.entryType", "SERVICE"] },
          ["$entries.serviceConfiguration"],
          { $concatArrays: [
            { $ifNull: ["$entries.packageConfiguration.selectedServices", []] },
            { $ifNull: ["$entries.packageConfiguration.addonServices", []] },
          ] },
        ],
      } } },
      { $unwind: "$configurations" },
    );
    if (resource.key === "cities" || resource.key === "states") {
      pipeline.push(
        { $lookup: { from: Location.collection.name, localField: "configurations.location.locationId", foreignField: "_id", as: "location" } },
        { $unwind: "$location" },
        { $project: { resourceId: `$location.${resource.field}` } },
      );
    } else {
      pipeline.push({ $project: { resourceId: `$configurations.${resource.field}` } });
    }
  }
  pipeline.push(
    { $match: { resourceId: { $type: "objectId" } } },
    { $group: { _id: { bookingId: "$_id", resourceId: "$resourceId" } } },
    { $group: { _id: "$_id.resourceId", count: { $sum: 1 } } },
    ...rankedLookup(resource.model.collection.name),
  );
  return Booking.aggregate(pipeline).option({ maxTimeMS: TIMEOUT });
}

async function coverage() {
  return User.aggregate([
    { $match: { role: Role.COORDINATOR, isActive: true, "coordinatorProfile.approvalStatus": ApprovalStatus.APPROVED } },
    { $unwind: "$coordinatorProfile.serviceableLocations" },
    { $match: { "coordinatorProfile.serviceableLocations.locationId": { $type: "objectId" } } },
    { $group: { _id: { coordinatorId: "$_id", locationId: "$coordinatorProfile.serviceableLocations.locationId" } } },
    { $group: { _id: "$_id.locationId", count: { $sum: 1 } } },
    ...rankedLookup(Location.collection.name, true),
  ]).option({ maxTimeMS: TIMEOUT });
}

export class DashboardCatalogueService {
  static async getAnalytics(capabilities: ReadonlySet<string>) {
    const jobs: Array<{ key: string; work: () => Promise<unknown> }> = [];
    for (const resource of resources) {
      if (!capabilities.has(resource.permission)) continue;
      jobs.push({ key: resource.key, work: () => countRecords(resource.model) });
      if (capabilities.has("booking.read")) {
        jobs.push({ key: resource.demand, work: () => rankDemand(resource) });
      }
    }
    if (capabilities.has("location.read") && capabilities.has("coordinator.read")) {
      jobs.push({ key: "coverage", work: coverage });
    }
    // Bound parallel database work to avoid flooding the connection pool.
    const result: Record<string, Section> = {};
    for (let i = 0; i < jobs.length; i += 5) {
      const batch = await Promise.all(jobs.slice(i, i + 5).map(job => section(job.key, job.work)));
      for (const [key, value] of batch) result[key] = value;
    }
    return result;
  }
}
