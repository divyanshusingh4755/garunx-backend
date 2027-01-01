export interface CustomerFamilyTreeAccess {
    type: "OWNER" | "MEMBER" | "NONE";
    actorId: string;
    ownerId: string;
    selfMemberId: string | null;
    hasFamilyTree: boolean;
    canManageAllMembers: boolean;
}
export declare function resolveCustomerFamilyTreeAccess(actorId: string): Promise<CustomerFamilyTreeAccess>;
//# sourceMappingURL=resolve-customer-family-tree-access.service%20copy.d.ts.map