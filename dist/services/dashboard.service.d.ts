import { type BookingFinancials } from "./dashboard-booking-finance.service.js";
type DashboardSection<T> = {
    status: "success";
    data: T;
} | {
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
export declare class DashboardService {
    private static loadSection;
    static getSummary(userId: string, capabilities: ReadonlySet<string>): Promise<DashboardSummary>;
}
export {};
//# sourceMappingURL=dashboard.service.d.ts.map