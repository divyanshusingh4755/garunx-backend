import { CAPABILITIES } from "../config/rbac-capabilities.js";
import { Permission } from "../models/permission.model.js";
import { RbacRole } from "../models/role.model.js";
import { RedisCacheService } from "./redis-cache.service.js";
import { AuthorizationCacheService } from "./authorization-cache.service.js";
import { CacheKeys } from "../cache/cache-keys.js";

const humanize = (value: string): string =>
    value
        .replace(/[_.-]/g, " ")
        .split(" ")
        .filter(Boolean)
        .map(
            word =>
                word.charAt(0).toUpperCase() +
                word.slice(1)
        )
        .join(" ");

export class RbacSyncService {
    static async synchronize() {
        const capabilities = [...new Set(CAPABILITIES)];

        if (capabilities.length !== CAPABILITIES.length) {
            throw new Error(
                "Duplicate capabilities found in RBAC registry"
            );
        }

        if (
            capabilities.some(
                key =>
                    !/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/.test(key)
            )
        ) {
            throw new Error(
                "Invalid capability key in RBAC registry"
            );
        }

        const superAdminRole = await RbacRole.findOne({
            key: "SUPER_ADMIN",
            isSystem: true,
            isActive: true,
        }).select("_id");

        if (!superAdminRole) {
            throw new Error(
                "Active system SUPER_ADMIN role not found"
            );
        }

        let createdPermissions = 0;

        for (const key of capabilities) {
            const [module = "", ...actions] = key.split(".");

            const actionName = humanize(
                actions.join(".")
            );

            const moduleName = humanize(module);

            const result = await Permission.updateOne(
                { key },
                {
                    $setOnInsert: {
                        key,
                        module,
                        name: `${moduleName} - ${actionName}`,
                        description:
                            `Allows ${actionName} access for ${moduleName}`,
                        isActive: true,
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    },
                },
                {
                    upsert: true,
                    runValidators: true,
                    timestamps: false,
                }
            );

            createdPermissions += result.upsertedCount;
        }

        const registeredPermissions =
            await Permission.find({
                key: { $in: capabilities },
            })
                .select("_id key isActive")
                .lean();

        const activePermissionIds =
            registeredPermissions
                .filter(permission => permission.isActive)
                .map(permission => permission._id);

        const inactiveCapabilities =
            registeredPermissions
                .filter(permission => !permission.isActive)
                .map(permission => permission.key);

        const roleResult = await RbacRole.updateOne(
            {
                _id: superAdminRole._id,
                key: "SUPER_ADMIN",
                isSystem: true,
                isActive: true,
                permissions: {
                    $not: {
                        $all: activePermissionIds,
                    },
                },
            },
            {
                $addToSet: {
                    permissions: {
                        $each: activePermissionIds,
                    },
                },
            }
        );

        const customPermissions = await Permission.find({
            key: { $nin: capabilities },
        })
            .select("key")
            .lean();

        await Promise.all([
            RedisCacheService.deleteByPattern(
                CacheKeys.rbacPermissionListPattern()
            ),
            RedisCacheService.deleteByPattern(
                CacheKeys.rbacPermissionDetailPattern()
            ),
            RedisCacheService.deleteByPattern(
                CacheKeys.rbacRoleListPattern()
            ),
            RedisCacheService.deleteByPattern(
                CacheKeys.rbacRoleDetailPattern()
            ),
            RedisCacheService.deleteByPattern(
                CacheKeys.rbacUserAccessPattern()
            ),
        ]);

        AuthorizationCacheService.invalidate();

        return {
            registeredCapabilities: capabilities.length,
            resolvedPermissions: registeredPermissions.length,
            createdPermissions,
            activePermissions: activePermissionIds.length,
            inactiveCapabilities,
            superAdminUpdated:
                roleResult.modifiedCount > 0,
            customPermissions:
                customPermissions.map(permission => permission.key),
        };
    }
}