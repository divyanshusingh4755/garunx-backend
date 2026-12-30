export declare class RbacSyncService {
    static synchronize(): Promise<{
        registeredCapabilities: number;
        resolvedPermissions: number;
        createdPermissions: number;
        activePermissions: number;
        inactiveCapabilities: string[];
        superAdminUpdated: boolean;
        customPermissions: string[];
    }>;
}
//# sourceMappingURL=rbac-sync.service.d.ts.map