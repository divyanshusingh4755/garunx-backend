export type EffectiveSnapshot = {
    userId: string;
    role: string;
    roles: {
        key: string;
        name: string;
    }[];
    permissions: string[];
    capabilities: string[];
    isSuperAdmin: boolean;
};
export declare function canonicalSnapshot(access: EffectiveSnapshot): string;
export declare class AuthorizationCacheService {
    static invalidate(): void;
    static metrics(): {
        hits: number;
        misses: number;
        mismatches: number;
        errors: number;
        skipped: number;
        invalidations: number;
    };
    static observe(access: EffectiveSnapshot): void;
}
//# sourceMappingURL=authorization-cache.service.d.ts.map