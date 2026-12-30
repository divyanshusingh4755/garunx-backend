export declare class DashboardEngagementService {
    static getAnalytics(adminId: string): Promise<{
        generatedAt: string;
        reviews: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    totalReviews: any;
                    customerReviews: number;
                    coordinatorReviews: number;
                    publishedReviews: number;
                    flaggedReviews: number;
                    averageCustomerRating: number | null;
                    ratedCustomerReviews: any;
                };
                directions: {
                    status: string;
                    count: number;
                }[];
                visibility: {
                    status: string;
                    count: number;
                }[];
                moderation: {
                    status: string;
                    count: number;
                }[];
                ratings: {
                    id: string;
                    name: string;
                    count: number;
                }[];
            };
        } | {
            status: "error";
            data: null;
        };
        queries: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    totalQueries: number;
                    pendingQueries: number;
                    ongoingQueries: number;
                    resolvedQueries: number;
                    rejectedQueries: number;
                    openQueries: any;
                    highPriorityOpen: any;
                    unassignedOpen: any;
                    unreadOpen: any;
                    openOver24Hours: any;
                    resolutionRate: number | null;
                    averageResolutionHours: number | null;
                    resolutionSampleSize: any;
                };
                statuses: {
                    status: string;
                    count: number;
                }[];
                requesterTypes: {
                    status: string;
                    count: number;
                }[];
                openPriorities: {
                    status: string;
                    count: number;
                }[];
                categories: any;
                recentActive: any;
            };
        } | {
            status: "error";
            data: null;
        };
        referrals: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    totalRewardRecords: number;
                    pendingRewards: number;
                    awardedRewards: number;
                    failedRewards: number;
                    distinctReferrers: any;
                    distinctReferredUsers: any;
                    awardRate: number | null;
                    referrerCouponValue: any;
                    referredCouponValue: any;
                    totalAwardedCouponValue: any;
                };
                statuses: {
                    status: string;
                    count: number;
                }[];
            };
        } | {
            status: "error";
            data: null;
        };
        coupons: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    totalCoupons: any;
                    administrativelyActive: any;
                    inactiveCoupons: number;
                    expiredCoupons: number;
                    upcomingCoupons: number;
                    exhaustedCoupons: number;
                    potentiallyAvailable: number;
                    recordedUsageCount: any;
                    userSpecificCoupons: any;
                };
                statuses: {
                    status: string;
                    count: number;
                }[];
                applicability: {
                    status: string;
                    count: number;
                }[];
                discountTypes: {
                    status: string;
                    count: number;
                }[];
                mostUsed: any;
            };
        } | {
            status: "error";
            data: null;
        };
        couponPerformance: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: {
                summary: {
                    qualifyingBookings: any;
                    recordedDiscount: any;
                    validDiscountRecords: any;
                    missingDiscountRecords: number;
                    averageRecordedDiscount: number | null;
                };
                ranking: any;
            };
        } | {
            status: "error";
            data: null;
        };
    } | null>;
    private static getReviewAnalytics;
    private static getQueryAnalytics;
    private static getReferralAnalytics;
    private static getCouponAnalytics;
    private static getCouponPerformance;
}
//# sourceMappingURL=dashboard-engagement.service.d.ts.map