import type { Metadata } from "next";
import { NotificationsView } from "@/components/features/notifications/notification-list";
import { requireAdmin } from "@/lib/auth/guards";
import { listNotifications } from "@/services/notifications";

export const metadata: Metadata = { title: "Notifications · Admin" };

export default async function AdminNotificationsPage() {
  const ctx = await requireAdmin();
  const items = await listNotifications(ctx.user.id, { limit: 100 });
  return <NotificationsView items={items} timezone="UTC" />;
}
