import type { Worker } from "bullmq";
import type { WorkerName } from "./job-definitions.js";
type WorkerState = "STARTING" | "READY" | "DEGRADED" | "STOPPED";
export declare function trackWorker(name: WorkerName, getState?: () => WorkerState): {
    cycle(completed: number, failed: number): void;
    completed(): void;
    failed(): void;
    error(): void;
    stop(): Promise<void>;
};
export declare function trackBullWorker(name: WorkerName, worker: Worker<any, any, any>): {
    cycle(completed: number, failed: number): void;
    completed(): void;
    failed(): void;
    error(): void;
    stop(): Promise<void>;
};
export {};
//# sourceMappingURL=worker-health.d.ts.map