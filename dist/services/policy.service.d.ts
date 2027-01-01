import { Types } from "mongoose";
type PolicyType = "TERMS" | "PRIVACY" | "REFUND";
type UserType = "User" | "Coordinator";
interface CreatePolicyPayload {
    type: PolicyType;
    userType: UserType;
    title: string;
    content: string;
}
interface UpdatePolicyPayload {
    title?: string;
    content?: string;
}
export declare class PolicyService {
    private static ensureValidId;
    static createPolicy(payload: CreatePolicyPayload): Promise<import("../models/policy.model.js").IContent & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        lifecycleStatus: string;
        revision: {};
    }>;
    static updatePolicy(id: string, payload: UpdatePolicyPayload): Promise<import("../models/policy.model.js").IContent & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        lifecycleStatus: string;
        revision: {};
    }>;
    static reviewPolicy(id: string, expectedRevision: number, reviewerId: string): Promise<import("../models/policy.model.js").IContent & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        lifecycleStatus: string;
        revision: {};
    }>;
    static getAllPolicies(page?: number, limit?: number, isActive?: boolean, type?: PolicyType, userType?: UserType): Promise<{
        data: (import("../models/policy.model.js").IContent & Required<{
            _id: Types.ObjectId;
        }> & {
            __v: number;
        } & {
            lifecycleStatus: string;
            revision: {};
        })[];
        total: number;
        page: number;
        limit: number;
        totalPages: number;
    }>;
    static togglePolicyStatus(id: string, isActive: boolean, actorId?: string): Promise<import("../models/policy.model.js").IContent & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    } & {
        lifecycleStatus: string;
        revision: {};
    }>;
    static getPolicyByType(type: PolicyType, userType: UserType): Promise<import("../models/policy.model.js").IContent & Required<{
        _id: Types.ObjectId;
    }> & {
        __v: number;
    }>;
    static exportPoliciesToCsv(policyIds: string[]): Promise<{
        csv: string;
        total: number;
    }>;
}
export {};
//# sourceMappingURL=policy.service.d.ts.map