import type { JobDefinition } from "./job-definitions.js";
type Work = readonly [JobDefinition, () => Promise<unknown>];
export declare function startManagedSchedule(name: string, expression: string, jobs: readonly Work[]): void;
export declare function stopManagedSchedules(): Promise<void>;
export {};
//# sourceMappingURL=scheduler.d.ts.map