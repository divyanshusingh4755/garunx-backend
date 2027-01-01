import type { JobDefinition } from "./job-definitions.js";
export declare function numericCounts(result: unknown): Record<string, number>;
export declare function runManagedJob(definition: JobDefinition, work: () => Promise<unknown>): Promise<void>;
//# sourceMappingURL=run-job.d.ts.map