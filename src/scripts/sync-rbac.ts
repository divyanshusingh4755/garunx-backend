import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { redisCacheClient } from "../config/redis.js";
import { RbacSyncService } from "../services/rbac-sync.service.js";

async function main(): Promise<void> {
    try {
        await connectDB();

        const result =
            await RbacSyncService.synchronize();

        console.log(
            "[RBAC] Synchronization completed"
        );

        console.log(
            JSON.stringify(result, null, 2)
        );
    } catch (error) {
        console.error(
            "[RBAC] Synchronization failed:",
            error
        );

        process.exitCode = 1;
    } finally {
        if (redisCacheClient.isOpen) {
            await redisCacheClient.disconnect();
        }

        await mongoose.disconnect();
    }
}

void main();