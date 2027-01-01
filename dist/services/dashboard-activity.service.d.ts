export declare class DashboardActivityService {
    static getActivity(adminId: string): Promise<{
        generatedAt: string;
        bookings: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: any[];
        } | {
            status: "error";
            data: null;
        };
        customers: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: (import("../models/user.model.js").IUser & Required<{
                _id: import("mongoose").Types.ObjectId;
            }> & {
                __v: number;
            })[];
        } | {
            status: "error";
            data: null;
        };
        coordinators: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: (import("../models/user.model.js").IUser & Required<{
                _id: import("mongoose").Types.ObjectId;
            }> & {
                __v: number;
            })[];
        } | {
            status: "error";
            data: null;
        };
        payments: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: any[];
        } | {
            status: "error";
            data: null;
        };
        refunds: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: any[];
        } | {
            status: "error";
            data: null;
        };
        research: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: (import("../models/family-research-request.model.js").IFamilyResearchRequest & Required<{
                _id: import("mongoose").Types.ObjectId;
            }> & {
                __v: number;
            })[];
        } | {
            status: "error";
            data: null;
        };
        audit: {
            status: "forbidden";
            data: null;
        } | {
            status: "success";
            data: ({
                action: string;
                actorRole: "ADMIN" | "COORDINATOR" | "USER" | "SYSTEM";
                resourceType: string;
                outcome: "SUCCESS" | "DENIED" | "FAILURE";
                occurredAt: NativeDate;
                requestId?: string | null;
                actorId?: import("mongoose").Types.ObjectId | null;
                resourceId?: string | null;
            } & {
                _id: import("mongoose").Types.ObjectId;
            } & {
                __v: number;
            } & Required<{
                _id: import("mongoose").Types.ObjectId;
            }>)[];
        } | {
            status: "error";
            data: null;
        };
    } | null>;
    private static getRecentBookings;
    private static getRecentUsers;
    private static getRecentPayments;
    private static getRecentRefunds;
    private static getRecentResearch;
    private static getRecentAudit;
}
//# sourceMappingURL=dashboard-activity.service.d.ts.map