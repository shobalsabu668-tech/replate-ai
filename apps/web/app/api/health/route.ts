import { timingSafeEqual } from "node:crypto";
import { pingDatabase } from "@/lib/db";
import { getEnv, integrationStatus } from "@/lib/env";
import { mlHealth } from "@/services/ml-client";

export const dynamic = "force-dynamic";

/** True when the request carries `Authorization: Bearer $CRON_SECRET`. */
function isOperator(request: Request): boolean {
  let secret: string | undefined;
  try {
    secret = getEnv().CRON_SECRET;
  } catch {
    return false;
  }
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Liveness/readiness probe. The public response says only whether the service
 * and its dependencies are up. Which integrations are configured (auth and
 * storage providers, ML, LLM) is reported only to operators, who send
 * `Authorization: Bearer $CRON_SECRET`. Secrets are never included.
 */
export async function GET(request: Request) {
  const [db, ml] = await Promise.all([pingDatabase(), mlHealth()]);
  const healthy = db.ok;
  const body: Record<string, unknown> = {
    status: healthy ? "ok" : "degraded",
    service: "replate-web",
    time: new Date().toISOString(),
    database: { ok: db.ok },
    mlService: { ok: ml.ok },
  };
  if (isOperator(request)) {
    let integrations: ReturnType<typeof integrationStatus> | { error: string };
    try {
      integrations = integrationStatus();
    } catch {
      integrations = { error: "configuration invalid" };
    }
    body.database = { ok: db.ok, latencyMs: db.latencyMs };
    body.mlService = { configured: "mlService" in integrations ? integrations.mlService : false, ok: ml.ok };
    body.integrations = integrations;
  }
  return Response.json(body, { status: healthy ? 200 : 503, headers: { "cache-control": "no-store" } });
}
