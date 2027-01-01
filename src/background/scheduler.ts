import cron from "node-cron";
import { runManagedJob } from "./run-job.js";
import type { JobDefinition } from "./job-definitions.js";

type Work = readonly [JobDefinition, () => Promise<unknown>];
const tasks = new Map<string, ReturnType<typeof cron.schedule>>();
const active = new Set<Promise<void>>();
let stopping = false;

export function startManagedSchedule(name: string, expression: string, jobs: readonly Work[]) {
  if (stopping || tasks.has(name)) return;
  let running = false;
  function run(): Promise<void> {
    if (stopping || running) return Promise.resolve();
    running = true;
    const execution = (async () => {
      for (const [definition, work] of jobs) {
        if (stopping) break;
        await runManagedJob(definition, work);
      }
    })()
      .catch(() => console.error("[BACKGROUND] Schedule failed:", name))
      .finally(() => {
        running = false;
        active.delete(execution);
      });
    active.add(execution);
    return execution;
  }
  tasks.set(name, cron.schedule(expression, run, { name, timezone: "UTC", noOverlap: true }));
  console.log("[BACKGROUND] Registered cron:", name, expression);
  // Recover overdue work immediately; the same lease is used on every instance.
  void run();
}

export async function stopManagedSchedules() {
  stopping = true;
  await Promise.allSettled(
    [...tasks.values()].map(async (task) => {
      await task.stop();
      await task.destroy();
    }),
  );
  tasks.clear();
  await Promise.allSettled([...active]);
}
