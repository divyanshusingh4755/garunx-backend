import { OutboxProcessorService } from "../services/outbox-processor.service.js";
import { trackWorker } from "../background/worker-health.js";
const OUTBOX_POLL_INTERVAL_MS = 3000;
const OUTBOX_BATCH_SIZE = 20;
let interval;
let active;
let tracker;
let stopping = false;
function processOutbox() {
    if (stopping || active)
        return active ?? Promise.resolve();
    active = (async () => {
        let completed = 0, failed = 0;
        try {
            for (let index = 0; index < OUTBOX_BATCH_SIZE && !stopping; index++) {
                const result = await OutboxProcessorService.processOne();
                if (!result.processed)
                    break;
                if (result.success)
                    completed++;
                else
                    failed++;
            }
            tracker?.cycle(completed, failed);
        }
        catch {
            tracker?.cycle(completed, failed);
            tracker?.error();
            console.error("[OUTBOX] Processing cycle failed");
        }
    })().finally(() => {
        active = undefined;
    });
    return active;
}
export const startOutboxWorker = () => {
    if (interval || stopping)
        return;
    tracker = trackWorker("outbox");
    interval = setInterval(() => {
        void processOutbox();
    }, OUTBOX_POLL_INTERVAL_MS);
    void processOutbox();
    console.log("Outbox worker started");
};
export const stopOutboxWorker = async () => {
    stopping = true;
    if (interval)
        clearInterval(interval);
    await active;
    await tracker?.stop();
};
//# sourceMappingURL=outbox.worker.js.map