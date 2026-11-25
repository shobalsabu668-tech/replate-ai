import "server-only";
import { withUser } from "@/lib/db";

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export async function listNotifications(userId: string, opts: { limit?: number; unreadOnly?: boolean } = {}): Promise<NotificationRow[]> {
  return withUser(userId, (tx) => tx<NotificationRow[]>`
    select id, type, title, body, link, read_at, created_at from public.notifications
    where user_id = ${userId} ${opts.unreadOnly ? tx`and read_at is null` : tx``}
    order by created_at desc limit ${Math.min(opts.limit ?? 50, 200)}`);
}

export async function unreadCount(userId: string): Promise<number> {
  return withUser(userId, async (tx) => {
    const [row] = await tx<{ n: number }[]>`select count(*)::int as n from public.notifications where user_id = ${userId} and read_at is null`;
    return row.n;
  });
}

export async function markNotificationsRead(userId: string, ids: string[] | "all"): Promise<void> {
  await withUser(userId, (tx) =>
    ids === "all"
      ? tx`update public.notifications set read_at = now() where user_id = ${userId} and read_at is null`
      : tx`update public.notifications set read_at = now() where user_id = ${userId} and id = any(${ids}::uuid[]) and read_at is null`,
  );
}
