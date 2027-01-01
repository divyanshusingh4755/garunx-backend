export interface BookingAnalyticsBucket {
    label: string;
    fromDate: Date;
    toDate: Date;
}
export declare class DashboardBookingService {
    static getAnalytics(buckets: BookingAnalyticsBucket[]): Promise<{
        financials: {
            status: "success";
            data: import("./dashboard-booking-finance.service.js").BookingFinancials;
        } | {
            status: "error";
            message: string;
        };
        period: {
            fromDate: string;
            toDate: string;
        };
        summary: {
            totalBookings: number;
            completed: number;
            cancelled: number;
            expired: number;
            completionRate: number;
            cancellationRate: number;
            expiryRate: number;
        };
        trends: {
            label: string;
            fromDate: string;
            toDate: string;
            count: number;
        }[];
        bookingStatuses: {
            status: string;
            count: number;
        }[];
        paymentStatuses: {
            status: string;
            count: number;
        }[];
    }>;
}
//# sourceMappingURL=dashboard-booking.service.d.ts.map