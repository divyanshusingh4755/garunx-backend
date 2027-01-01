import {
  getBookingFinancials,
  type BookingFinancials,
} from "./dashboard-booking-finance.service.js";
import { User } from "../models/user.model.js";
import { Review } from "../models/review.model.js";
import { FamilyMember } from "../models/family-member.model.js";
import { FamilyResearchRequest } from "../models/family-research-request.model.js";
import { UserQuery } from "../models/userQuery.model.js";
import { BookingService } from "./booking.service.js";
import { Role } from "../types/rbac.js";

type DashboardSection<T> =
  | {
      status: "success";
      data: T;
    }
  | {
      status: "error";
      message: string;
    };

type DashboardSummary = {
  users?: DashboardSection<{
    total: number;
  }>;

  coordinators?: DashboardSection<{
    total: number;
    completedProfiles: number;
  }>;

  bookings?: DashboardSection<{
    total: number;
    pending: number;
    fullyPaidBookingValue: number;
  }>;

  bookingFinancials?: DashboardSection<BookingFinancials>;

  research?: DashboardSection<{
    active: number;
  }>;

  familyTrees?: DashboardSection<{
    total: number;
  }>;

  queries?: DashboardSection<{
    active: number;
  }>;

  reviews?: DashboardSection<{
    total: number;
  }>;
};

export class DashboardService {
  private static async loadSection<T>(
    name: string,
    loader: () => Promise<T>,
  ): Promise<DashboardSection<T>> {
    try {
      const data = await loader();

      return {
        status: "success",
        data,
      };
    } catch (error) {
      console.error(`Dashboard section failed: ${name}`, error);

      return {
        status: "error",
        message: "Statistics unavailable",
      };
    }
  }

  static async getSummary(
    userId: string,
    capabilities: ReadonlySet<string>,
  ): Promise<DashboardSummary> {
    const summary: DashboardSummary = {};

    const tasks: Promise<void>[] = [];

    // Customer statistics
    if (capabilities.has("user.read")) {
      tasks.push(
        (async () => {
          summary.users = await this.loadSection("users", async () => ({
            total: await User.countDocuments({
              role: Role.USER,
            }),
          }));
        })(),
      );
    }

    // Coordinator statistics
    if (capabilities.has("coordinator.read")) {
      tasks.push(
        (async () => {
          summary.coordinators = await this.loadSection("coordinators", async () => {
            const [total, completedProfiles] = await Promise.all([
              User.countDocuments({
                role: Role.COORDINATOR,
              }),

              User.countDocuments({
                role: Role.COORDINATOR,
                isComplete: true,
              }),
            ]);

            return {
              total,
              completedProfiles,
            };
          });
        })(),
      );
    }

    // Booking statistics
    if (capabilities.has("booking.read")) {
      tasks.push(
        (async () => {
          summary.bookings = await this.loadSection("bookings", async () => {
            const stats = await BookingService.getBookingStats({
              userId,
              role: Role.ADMIN,
            });

            return {
              total: stats.totalBookings,

              pending: stats.pendingPaymentBookings + stats.assignmentPendingBookings,

              fullyPaidBookingValue: stats.totalRevenue,
            };
          });
        })(),
      );
    }

    // Isolate finance aggregation failures from the existing booking card.
    if (capabilities.has("booking.read")) {
      tasks.push(
        (async () => {
          summary.bookingFinancials = await this.loadSection("bookingFinancials", () =>
            getBookingFinancials(),
          );
        })(),
      );
    }

    // Family research statistics
    if (capabilities.has("family_research.read")) {
      tasks.push(
        (async () => {
          summary.research = await this.loadSection("research", async () => ({
            active: await FamilyResearchRequest.countDocuments({
              status: {
                $in: ["PENDING_PAYMENT", "IN_PROGRESS"],
              },
            }),
          }));
        })(),
      );
    }

    // Family tree statistics
    if (capabilities.has("family_tree.read_any")) {
      tasks.push(
        (async () => {
          summary.familyTrees = await this.loadSection("familyTrees", async () => {
            const result = await FamilyMember.aggregate<{
              total: number;
            }>([
              {
                $match: {
                  isDeleted: false,
                  relation: "SELF",
                },
              },
              {
                $group: {
                  _id: "$ownerId",
                },
              },
              {
                $count: "total",
              },
            ]);

            return {
              total: result[0]?.total ?? 0,
            };
          });
        })(),
      );
    }

    // Support query statistics
    if (capabilities.has("user_query.read")) {
      tasks.push(
        (async () => {
          summary.queries = await this.loadSection("queries", async () => ({
            active: await UserQuery.countDocuments({
              isDeleted: false,
              status: {
                $in: ["PENDING", "ONGOING"],
              },
            }),
          }));
        })(),
      );
    }

    // Review statistics
    if (capabilities.has("review.read_all")) {
      tasks.push(
        (async () => {
          summary.reviews = await this.loadSection("reviews", async () => ({
            total: await Review.countDocuments({
              isDeleted: false,
            }),
          }));
        })(),
      );
    }

    await Promise.all(tasks);

    return summary;
  }
}
