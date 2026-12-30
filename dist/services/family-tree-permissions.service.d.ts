export interface FamilyTreeNodePermissions {
    canView: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canAddRelative: boolean;
    canLink: boolean;
    canUnlink: boolean;
    canRestore: boolean;
}
export interface FamilyTreePermissionContext {
    type: "OWNER" | "MEMBER" | "NONE";
    actorId: string;
    ownerId: string;
    selfMemberId: string | null;
}
export declare class FamilyTreePermissionsService {
    static emptyPermissions(): FamilyTreeNodePermissions;
    static getNodePermissions(context: FamilyTreePermissionContext): Promise<Map<string, FamilyTreeNodePermissions>>;
}
//# sourceMappingURL=family-tree-permissions.service.d.ts.map