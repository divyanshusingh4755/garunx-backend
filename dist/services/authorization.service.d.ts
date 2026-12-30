import { Role } from "../types/rbac.js";
export type Policy = {
    capability: string;
    requiredPermissions: string[];
    matchType: string;
    isActive: boolean;
};
export declare function evaluatePolicy(policy: Policy, permissions: Set<string>): boolean;
export declare const defaultPolicy: (capability: string) => Policy;
export declare class AuthorizationService {
    static resolve(userId: string): Promise<{
        userId: string;
        role: Role;
        roles: {
            key: string;
            name: string;
        }[];
        permissions: Set<string>;
        isSuperAdmin: boolean;
    } | null>;
    static allows(access: NonNullable<Awaited<ReturnType<typeof AuthorizationService.resolve>>>, capability: string): Promise<boolean>;
    static effective(userId: string): Promise<{
        permissions: string[];
        capabilities: string[];
        userId: string;
        role: Role;
        roles: {
            key: string;
            name: string;
        }[];
        isSuperAdmin: boolean;
    } | null>;
}
//# sourceMappingURL=authorization.service.d.ts.map