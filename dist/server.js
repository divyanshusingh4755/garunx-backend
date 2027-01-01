import "dotenv/config";
import { EmailService } from "./utils/sendEmail.js";
import { createServer } from "node:http";
import mongoose from "mongoose";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { initializeSocket } from "./socket/index.js";
import { startBookingCronJobs } from "./cron/booking.cron.js";
import { startCartCronJobs } from "./cron/cart.cron.js";
import { stopManagedSchedules } from "./background/scheduler.js";
import { startNotificationReminderJob } from "./cron/notification-reminder.cron.js";
const rawPort = process.env.PORT?.trim() ?? "3000";
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
}
let server;
let io;
let isShuttingDown = false;
let stopBackgroundWorkers;
const shutdown = async (reason, exitCode) => {
    if (isShuttingDown) {
        return;
    }
    isShuttingDown = true;
    console.error(`Shutting down: ${reason}`);
    const closeDatabase = async () => {
        {
            let timeout;
            try {
                await Promise.race([
                    Promise.allSettled([stopManagedSchedules(), stopBackgroundWorkers?.()]),
                    new Promise((_, reject) => {
                        timeout = setTimeout(() => reject(new Error("Timeout")), 25000);
                    }),
                ]);
            }
            catch {
                console.error("[BACKGROUND] Shutdown exceeded deadline or failed");
            }
            finally {
                if (timeout)
                    clearTimeout(timeout);
            }
        }
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    };
    if (!server) {
        try {
            await closeDatabase();
        }
        finally {
            process.exit(exitCode);
        }
    }
    if (io) {
        io.close();
    }
    server.close(async (error) => {
        try {
            await closeDatabase();
        }
        catch (disconnectError) {
            console.error("MongoDB disconnect failed:", disconnectError);
            process.exit(1);
        }
        if (error) {
            console.error("HTTP server shutdown failed:", error);
            process.exit(1);
        }
        process.exit(exitCode);
    });
};
const startServer = async () => {
    if (process.env.SMTP_VERIFY_ON_STARTUP === "true") {
        // Keep unrelated APIs available if email is down. The email check CLI is fail-fast.
        try {
            await EmailService.verify();
            console.log("[EMAIL] SMTP verified");
        }
        catch {
            console.error("[EMAIL] SMTP unavailable at startup; email requests will report delivery errors");
        }
    }
    await connectDB();
    server = createServer(app);
    io = initializeSocket(server);
    /*
     * Workers may depend on MongoDB and Socket.IO.
     * Start them only after both are initialized.
     */
    stopBackgroundWorkers = (await import("./workers/index.js")).stopBackgroundWorkers;
    startCartCronJobs();
    startBookingCronJobs();
    startNotificationReminderJob();
    server.listen(port, () => {
        console.log(`Server running on port ${port}`);
        console.log("Socket.IO server initialized");
    });
    server.on("error", (error) => {
        void shutdown(error.message, 1);
    });
};
process.on("unhandledRejection", (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    void shutdown(`Unhandled rejection: ${message}`, 1);
});
process.on("uncaughtException", (error) => {
    void shutdown(`Uncaught exception: ${error.message}`, 1);
});
process.on("SIGTERM", () => {
    void shutdown("SIGTERM received", 0);
});
process.on("SIGINT", () => {
    void shutdown("SIGINT received", 0);
});
startServer().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    void shutdown(`Startup failed: ${message}`, 1);
});
//# sourceMappingURL=server.js.map