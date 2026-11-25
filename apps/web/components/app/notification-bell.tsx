"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Bell } from "lucide-react";
import { markNotificationsReadAction } from "@/app/actions/operations";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface Item {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

const POLL_MS = 30_000;

async function fetchNotifications(): Promise<{ unread: number; items: Item[] } | null> {
  try {
    const res = await fetch("/api/notifications", { cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null; // offline — keep the last state
  }
}

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} d ago`;
}

/**
 * In-app notifications. Polls /api/notifications every 30 s while the tab is
 * visible (documented alternative to realtime subscriptions).
 */
export function NotificationBell({ allHref = "/app/notifications" }: { allHref?: string }) {
  const router = useRouter();
  const [data, setData] = useState<{ unread: number; items: Item[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  // State is only updated from the fetch callback (never synchronously in an effect).
  const load = useCallback(
    () =>
      fetchNotifications().then((next) => {
        if (next) setData(next);
      }),
    [],
  );

  useEffect(() => {
    const initial = setTimeout(load, 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const markAll = () =>
    startTransition(async () => {
      await markNotificationsReadAction("all");
      await load();
      router.refresh();
    });

  const openItem = (item: Item) =>
    startTransition(async () => {
      if (!item.readAt) await markNotificationsReadAction([item.id]);
      setOpen(false);
      await load();
    });

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (v) void load(); }}>
      <PopoverTrigger asChild>
        <button
          className="relative grid size-9 place-items-center rounded-full text-ink-muted hover:bg-muted hover:text-ink"
          aria-label={data.unread > 0 ? `Notifications, ${data.unread} unread` : "Notifications"}
        >
          <Bell className="size-[1.15rem]" />
          {data.unread > 0 && (
            <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-emerald px-1 text-[0.6rem] font-bold leading-4 text-white">
              {data.unread > 99 ? "99+" : data.unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-semibold text-ink">Notifications</p>
          {data.unread > 0 && (
            <button onClick={markAll} className="text-xs font-medium text-emerald-700 hover:underline">
              Mark all as read
            </button>
          )}
        </div>
        {data.items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-ink-muted">You&apos;re all caught up.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {data.items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.link ?? allHref}
                  onClick={() => openItem(item)}
                  className={cn("flex gap-3 px-4 py-3 hover:bg-muted", !item.readAt && "bg-emerald-50/50")}
                >
                  <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.readAt ? "bg-transparent" : "bg-emerald")} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{item.title}</span>
                    {item.body && <span className="mt-0.5 line-clamp-2 block text-xs text-ink-muted">{item.body}</span>}
                    <span className="mt-1 block text-[0.7rem] text-ink-muted">{timeAgo(item.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-line px-4 py-2.5 text-center">
          <Link href={allHref} onClick={() => setOpen(false)} className="text-xs font-medium text-emerald-700 hover:underline">
            View all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
