import { after } from "next/server";
import { getAppContext } from "@/lib/auth";
import { maybeRunMaintenance } from "@/services/maintenance";
import { listNotifications, unreadCount } from "@/services/notifications";

export const dynamic = "force-dynamic";

/** Polled by the notification bell (every 30 s while the tab is visible). */
export async function GET() {
  const ctx = await getAppContext();
  if (!ctx) return Response.json({ error: "Not signed in" }, { status: 401 });
  // Any open tab keeps expiry and deadline warnings running between scheduled
  // runs (at most once a minute per instance; see services/maintenance.ts).
  after(() => maybeRunMaintenance());
  const [count, items] = await Promise.all([unreadCount(ctx.user.id), listNotifications(ctx.user.id, { limit: 8 })]);
  return Response.json({ unread: count, items }, { headers: { "cache-control": "no-store" } });
}
