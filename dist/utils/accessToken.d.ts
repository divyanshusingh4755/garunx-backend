import { type JwtPayload } from "jsonwebtoken";
import { Role } from "../types/rbac.js";
export interface AccessTokenPayload extends JwtPayload {
    userId: string;
    role: Role;
    familyId?: string;
}
export declare const getAccessSecret: () => string;
export declare const verifyAccessToken: (token: string) => AccessTokenPayload | null;
export declare function hasLiveAccess(payload: AccessTokenPayload): Promise<boolean>;
//# sourceMappingURL=accessToken.d.ts.map