import { timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { runMaintenance } from "@/services/maintenance";

export const dynamic = "force-dynamic";

/**
 * Scheduled maintenance (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`).
 * Expires stale offers/listings and raises deadline warnings.
 */
export async function GET(request: Request) {
  const secret = getEnv().CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runMaintenance();
  return Response.json({ ok: true, result: result ?? "skipped: another run in progress" });
}
