export declare class DashboardFamilyService {
    static getAnalytics(adminId: string): Promise<{
        generatedAt: string;
        trees: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    totalTrees: any;
                    totalMembers: any;
                    livingMembers: any;
                    deceasedMembers: any;
                    linkedUsers: any;
                    sharedTrees: any;
                    averageMembersPerTree: number | null;
                };
                lifeStatuses: {
                    status: string;
                    count: number;
                }[];
                memberGrowth: {
                    month: string;
                    count: number;
                }[];
                treeGrowth: {
                    month: string;
                    count: number;
                }[];
            };
        } | {
            status: "error";
            data: null;
        };
        accessRequests: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                invitations: {
                    pending: any;
                    approved: any;
                    rejected: any;
                    expired: any;
                };
                joinRequests: {
                    pending: any;
                    approved: any;
                    rejected: any;
                };
            };
        } | {
            status: "error";
            data: null;
        };
        research: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    total: number;
                    pendingPayment: number;
                    inProgress: number;
                    completed: number;
                    cancelled: number;
                    completionRate: number | null;
                    averageCompletionDays: number | null;
                    completionSampleCount: any;
                };
                statuses: {
                    status: string;
                    count: number;
                }[];
                growth: {
                    month: string;
                    count: number;
                }[];
            };
        } | {
            status: "error";
            data: null;
        };
        researchFinance: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                currency: string;
                grossCollected: number;
                successfulRefunds: number;
                pendingRefunds: number;
                awaitingPayment: number;
                netCollections: number;
            };
        } | {
            status: "error";
            data: null;
        };
    } | null>;
    private static getTreeAnalytics;
    private static getAccessAnalytics;
    private static getResearchAnalytics;
    private static getResearchFinance;
}
//# sourceMappingURL=dashboard-family.service.d.ts.map