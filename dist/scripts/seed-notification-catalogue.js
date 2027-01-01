import "dotenv/config";
import mongoose from "mongoose";
import { auditNotificationTemplates, seedMissingNotificationTemplates, } from "../services/notification-template-catalogue.service.js";
async function main() {
    if (!process.env.MONGO_URI)
        throw new Error("MONGO_URI required");
    await mongoose.connect(process.env.MONGO_URI);
    try {
        const result = process.argv.includes("--apply")
            ? await seedMissingNotificationTemplates()
            : await auditNotificationTemplates();
        console.log(JSON.stringify(result, null, 2));
        if (result.issues.length)
            process.exitCode = 1;
    }
    finally {
        await mongoose.disconnect();
    }
}
main().catch(() => {
    console.error("Notification catalogue check failed");
    process.exitCode = 1;
});
//# sourceMappingURL=seed-notification-catalogue.js.map