import { FamilyRelation } from "../types/enums.js";
export type AdminFamilyTreeType = "ALL" | "INDIVIDUAL" | "SHARED";
export interface GetAdminFamilyTreesQuery {
    page?: number;
    limit?: number;
    search?: string;
    treeType?: AdminFamilyTreeType;
}
export declare class FamilyTreeAdminService {
    static getAllTrees(query?: GetAdminFamilyTreesQuery): Promise<{
        trees: any;
        pagination: {
            currentPage: number;
            totalPages: number;
            totalTrees: any;
            limit: number;
            hasNextPage: boolean;
            hasPreviousPage: boolean;
        };
    }>;
    static getLinkedUsers(ownerId: string): Promise<{
        treeOwnerId: string;
        totalUsers: number;
        users: ({
            userId: string;
            memberId: string | null;
            fullName: string | null;
            email: string | null;
            phoneNumber: string | null;
            userReference: string;
            accessType: "MEMBER";
            relation: FamilyRelation | null;
            isActive: boolean;
        } | {
            userId: string;
            memberId: string | null;
            fullName: string | null;
            email: string | null;
            phoneNumber: string | null;
            userReference: string;
            accessType: "OWNER";
            relation: FamilyRelation | null;
            isActive: boolean;
        })[];
    }>;
}
//# sourceMappingURL=family-tree-admin.service.d.ts.map