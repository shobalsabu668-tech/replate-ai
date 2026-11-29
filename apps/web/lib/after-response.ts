import "server-only";
import { after } from "next/server";
import { logger } from "@/lib/logger";

/**
 * Run `task` after the response has been sent (Next.js `after`), so it neither
 * delays the page nor gets cut off when a serverless function freezes.
 * Outside a request (seed scripts, tests) `after` is unavailable and the task
 * runs immediately instead. Failures are logged, never thrown.
 */
export async function afterResponse(label: string, task: () => Promise<unknown>): Promise<void> {
  const run = async () => {
    try {
      await task();
    } catch (error) {
      logger.warn(`${label} failed`, { error });
    }
  };
  try {
    after(run);
  } catch {
    await run();
  }
}
