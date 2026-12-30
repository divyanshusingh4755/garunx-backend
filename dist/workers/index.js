import { notificationEmailWorker } from "./notification-email.worker.js";
export const stopEmailWorker = () => notificationEmailWorker.close();
import "./notification-push.worker.js";
import "./notification-chat-push.worker.js";
import { startOutboxWorker } from "./outbox.worker.js";
startOutboxWorker();
console.log("Background workers started");
//# sourceMappingURL=index.js.map
