import type { Metadata } from "next";
import { NotificationsView } from "@/components/features/notifications/notification-list";
import { requireOrganization } from "@/lib/auth/guards";
import { listNotifications } from "@/services/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const ctx = await requireOrganization();
  const items = await listNotifications(ctx.user.id, { limit: 100 });
  return <NotificationsView items={items} timezone={ctx.organization.timezone} />;
}
