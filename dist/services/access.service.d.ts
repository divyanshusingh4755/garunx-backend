interface ResolveTreeOwnerParams {
    actorId: string;
    actorRole?: string;
    requestedOwnerId?: string;
    allowSharedGraph?: boolean;
}
export interface ResolvedFamilyTreeAccess {
    ownerId: string;
    sharedCustomerId?: string;
    bookingId?: string;
    bookingReference?: string;
}
export declare const resolveFamilyTreeOwnerId: ({ actorId, actorRole, requestedOwnerId, allowSharedGraph, }: ResolveTreeOwnerParams) => Promise<ResolvedFamilyTreeAccess>;
export {};
//# sourceMappingURL=access.service.d.ts.map