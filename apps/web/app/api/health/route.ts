import { pingDatabase } from "@/lib/db";
import { integrationStatus } from "@/lib/env";
import { mlHealth } from "@/services/ml-client";

export const dynamic = "force-dynamic";

/** Liveness/readiness probe. Reports configured integrations, never secrets. */
export async function GET() {
  const [db, ml] = await Promise.all([pingDatabase(), mlHealth()]);
  let integrations: ReturnType<typeof integrationStatus> | { error: string };
  try {
    integrations = integrationStatus();
  } catch {
    integrations = { error: "configuration invalid" };
  }
  const healthy = db.ok;
  return Response.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "replate-web",
      time: new Date().toISOString(),
      database: { ok: db.ok, latencyMs: db.latencyMs },
      mlService: { configured: "mlService" in integrations ? integrations.mlService : false, ok: ml.ok },
      integrations,
    },
    { status: healthy ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
