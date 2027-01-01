import { notificationEmailWorker } from "./notification-email.worker.js";
import { notificationPushWorker } from "./notification-push.worker.js";
import { notificationChatPushWorker } from "./notification-chat-push.worker.js";
import { startOutboxWorker, stopOutboxWorker } from "./outbox.worker.js";
import { trackBullWorker } from "../background/worker-health.js";
const workers = [
    {
        worker: notificationEmailWorker,
        tracker: trackBullWorker("notification-email", notificationEmailWorker),
    },
    {
        worker: notificationPushWorker,
        tracker: trackBullWorker("notification-push", notificationPushWorker),
    },
    {
        worker: notificationChatPushWorker,
        tracker: trackBullWorker("notification-chat-push", notificationChatPushWorker),
    },
];
startOutboxWorker();
console.log("Background workers registered; readiness is recorded independently");
export const stopEmailWorker = () => notificationEmailWorker.close();
export async function stopBackgroundWorkers() {
    await Promise.allSettled([
        stopOutboxWorker(),
        ...workers.map(async ({ worker, tracker }) => {
            try {
                await worker.close();
            }
            finally {
                await tracker.stop();
            }
        }),
    ]);
}
//# sourceMappingURL=index.js.map