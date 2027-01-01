export declare function referenceId(value: unknown): string | undefined;
export declare function adminDisplayNames(references: unknown[]): Promise<Record<string, string>>;
export declare function enrichPolicyActors<T extends {
    reviewedBy?: unknown;
    publishedBy?: unknown;
}>(policies: T[]): Promise<(T & {
    reviewedByName: string | null;
    publishedByName: string | null;
})[]>;
//# sourceMappingURL=adminDisplayNames.d.ts.map