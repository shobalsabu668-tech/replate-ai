import "server-only";
import { withSystem } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Expires stale offers/listings and raises deadline warnings
 * (private.run_maintenance). Invoked:
 *   - lazily from authenticated layouts (at most once a minute per instance), and
 *   - from /api/cron/maintenance (Vercel Cron) for scheduled runs.
 * Acceptance is independently protected: the workflow functions re-check the
 * deadline inside the transaction, so a missed run can never allow expired food
 * to be accepted.
 */
const MIN_INTERVAL_MS = 60_000;

declare global {
  var __replateMaintenanceAt: number | undefined;
}

export async function runMaintenance(): Promise<Record<string, unknown> | null> {
  return withSystem(async (tx) => {
    // Only one instance runs maintenance at a time.
    const [lock] = await tx<{ locked: boolean }[]>`select pg_try_advisory_xact_lock(724117) as locked`;
    if (!lock.locked) return null;
    const [row] = await tx<{ result: Record<string, unknown> }[]>`select private.run_maintenance() as result`;
    return row.result;
  });
}

export async function maybeRunMaintenance(): Promise<void> {
  const now = Date.now();
  if (globalThis.__replateMaintenanceAt && now - globalThis.__replateMaintenanceAt < MIN_INTERVAL_MS) return;
  globalThis.__replateMaintenanceAt = now;
  try {
    await runMaintenance();
  } catch (error) {
    logger.warn("maintenance run failed", { error });
  }
}
