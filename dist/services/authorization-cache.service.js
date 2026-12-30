import { createHash, randomUUID } from "node:crypto";
import { redisCacheClient } from "../config/redis.js";
// Shadow mode only: no Redis result is ever returned to an authorization caller.
const pending = new Set();
const MAX_PENDING = 32;
const TTL_SECONDS = 60;
const counters = { hits: 0, misses: 0, mismatches: 0, errors: 0, skipped: 0, invalidations: 0 };
export function canonicalSnapshot(access) {
    return JSON.stringify({
        userId: access.userId,
        role: access.role,
        roles: access.roles
            .map(({ key, name }) => ({ key, name }))
            .sort((a, b) => a.key.localeCompare(b.key) || a.name.localeCompare(b.name)),
        permissions: [...access.permissions].sort(),
        capabilities: [...access.capabilities].sort(),
        isSuperAdmin: access.isSuperAdmin,
    });
}
function namespaceKey() {
    return `rbac:shadow:v2:${createHash("sha256")
        .update(process.env.RBAC_CACHE_NAMESPACE || "garunx")
        .digest("hex")}`;
}
export class AuthorizationCacheService {
    // Global generation rotation avoids enumerating keys or missing shared roles.
    // Shadow only: a failed rotation cannot grant access.
    static invalidate() {
        if (process.env.RBAC_CACHE_SHADOW !== "true")
            return;
        if (!redisCacheClient.isReady || pending.size >= MAX_PENDING) {
            counters.skipped++;
            return;
        }
        const operation = `invalidate:${randomUUID()}`;
        pending.add(operation);
        void redisCacheClient
            .set(`${namespaceKey()}:generation`, randomUUID())
            .then(() => {
            counters.invalidations++;
        })
            .catch(() => {
            counters.errors++;
        })
            .finally(() => {
            pending.delete(operation);
        });
    }
    static metrics() {
        return { ...counters };
    }
    static observe(access) {
        if (process.env.RBAC_CACHE_SHADOW !== "true")
            return;
        if (!redisCacheClient.isReady || pending.size >= MAX_PENDING) {
            counters.skipped++;
            return;
        }
        const prefix = namespaceKey();
        const userHash = createHash("sha256").update(access.userId).digest("hex");
        const key = `${prefix}:${userHash}`;
        if (pending.has(key)) {
            counters.skipped++;
            return;
        }
        const snapshot = canonicalSnapshot(access);
        pending.add(key);
        void (async () => {
            try {
                const generation = (await redisCacheClient.get(`${prefix}:generation`)) ?? "initial";
                const snapshotKey = `${key}:${generation}`;
                const cached = await redisCacheClient.get(snapshotKey);
                if (cached === null)
                    counters.misses++;
                else if (cached === snapshot)
                    counters.hits++;
                else
                    counters.mismatches++;
                if (cached !== snapshot && redisCacheClient.isReady) {
                    await redisCacheClient.set(snapshotKey, snapshot, { EX: TTL_SECONDS });
                }
            }
            catch {
                counters.errors++;
            }
            finally {
                pending.delete(key);
            }
        })();
    }
}
//# sourceMappingURL=authorization-cache.service.js.map