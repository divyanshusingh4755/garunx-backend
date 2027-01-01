import { Types } from "mongoose";
export declare class AdminApplicationService {
    static submit(input: {
        fullName: string;
        email: string;
        phoneNumber?: string;
        password: string;
    }): Promise<{
        applicationId: string;
        status: "PENDING" | "APPROVED" | "REJECTED";
    }>;
    static list(status?: string, options?: {
        page?: number;
        limit?: number;
        searchTerm?: string;
    }): Promise<{
        data: (import("../models/admin-application.model.js").IAdminApplication & {
            _id: Types.ObjectId;
        } & {
            __v: number;
        })[];
        total: number;
        currentPage: number;
        limit: number;
        totalPages: number;
    }>;
    static decide(applicationId: string, adminId: string, decision: "APPROVED" | "REJECTED"): Promise<{
        applicationId: string;
        status: "APPROVED" | "REJECTED";
        adminId: string | null;
    }>;
}
//# sourceMappingURL=admin-application.service.d.ts.map