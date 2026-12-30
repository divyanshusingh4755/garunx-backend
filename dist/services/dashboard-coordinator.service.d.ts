export declare class DashboardCoordinatorService {
    static getAnalytics(adminId: string): Promise<{
        performance: {
            status: "success";
            data: {
                accepted: number;
                rejected: number;
                expired: number;
                acceptanceRate: number | null;
                requestStatuses: {
                    status: string;
                    count: number;
                }[];
                completedBookings: any;
                workload: any;
            };
        } | {
            status: "error";
            data: null;
        } | {
            status: "forbidden";
            data: null;
        };
        coverage: {
            status: "success";
            data: {
                topLocations: any;
                coveredLocations: any;
            };
        } | {
            status: "error";
            data: null;
        } | {
            status: "forbidden";
            data: null;
        };
        generatedAt: string;
        summary: {
            total: any;
            active: any;
            inactive: number;
            approved: any;
            available: any;
            autoAssignmentCandidates: any;
            averageRating: number | null;
            totalRatings: any;
        };
        approvalStatuses: {
            status: string;
            count: number;
        }[];
        availabilityStatuses: {
            status: string;
            count: number;
        }[];
        identityStatuses: {
            status: string;
            count: number;
        }[];
        bankStatuses: {
            status: string;
            count: number;
        }[];
        topRated: any;
    } | null>;
    private static getBookingPerformance;
    private static getLocationCoverage;
}
//# sourceMappingURL=dashboard-coordinator.service.d.ts.map