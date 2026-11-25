import Link from "next/link";
import { Bell } from "lucide-react";
import { markNotificationsReadAction } from "@/app/actions/operations";
import { ActionButton } from "@/components/common/action-button";
import { EmptyState, PageHeader } from "@/components/common/layout";
import { formatDateTime } from "@/lib/domain/time";
import { cn } from "@/lib/utils";
import type { NotificationRow } from "@/services/notifications";

export function NotificationsView({ items, timezone }: { items: NotificationRow[]; timezone: string }) {
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "You're all caught up."}
        actions={unread > 0 ? <ActionButton variant="outline" className="h-9" action={markNotificationsReadAction} payload="all">Mark all as read</ActionButton> : undefined}
      />
      {items.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" description="Offers, requests, pickups, handovers, expiries and forecasts appear here." />
      ) : (
        <ul className="overflow-hidden rounded-xl border border-line bg-card shadow-card divide-y divide-line">
          {items.map((n) => (
            <li key={n.id} className={cn("flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center", !n.readAt && "bg-emerald-50/40")}>
              <span aria-hidden className={cn("hidden size-2 shrink-0 rounded-full sm:block", n.readAt ? "bg-transparent" : "bg-emerald")} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{n.link ? <Link href={n.link} className="hover:text-emerald-700">{n.title}</Link> : n.title}</p>
                {n.body && <p className="mt-0.5 text-sm text-ink-muted">{n.body}</p>}
                <p className="mt-1 text-xs text-ink-muted">{formatDateTime(n.createdAt, timezone)}</p>
              </div>
              {!n.readAt && (
                <ActionButton variant="ghost" className="h-8" action={markNotificationsReadAction} payload={[n.id]} successMessage="Marked as read">
                  Mark read
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
