"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CheckCheck, ChevronsUpDown, FlaskConical, LogOut, Menu, Settings, ShieldCheck } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, BUSINESS_NAV, isActive, RECIPIENT_NAV, type NavGroup } from "./nav";
import { NotificationBell } from "./notification-bell";

export interface ShellUser {
  name: string;
  email: string;
  isAdmin: boolean;
}

export interface ShellOrg {
  name: string;
  kind: "business" | "recipient";
  status: string;
  isDemo: boolean;
}

export type ShellVariant = "business" | "recipient" | "admin";

function navFor(variant: ShellVariant): NavGroup[] {
  return variant === "admin" ? ADMIN_NAV : variant === "recipient" ? RECIPIENT_NAV : BUSINESS_NAV;
}

function NavList({ variant, onNavigate }: { variant: ShellVariant; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {navFor(variant).map((group, i) => (
        <div key={i}>
          {group.label && <p className="mb-1.5 px-3 text-[0.7rem] font-semibold uppercase tracking-wider text-ink-muted/80">{group.label}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(item, pathname);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      active ? "bg-emerald-50 text-forest" : "text-ink-muted hover:bg-muted hover:text-ink",
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", active ? "text-emerald" : "text-ink-muted/80 group-hover:text-ink")} aria-hidden />
                    {item.label}
                    {active && <span aria-hidden className="ml-auto h-4 w-1 rounded-full bg-emerald" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function OrgCard({ org, variant }: { org: ShellOrg | null; variant: ShellVariant }) {
  if (variant === "admin") {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-line bg-canvas px-3 py-2.5">
        <span className="grid size-8 place-items-center rounded-md bg-forest text-lime">
          <ShieldCheck className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">Platform administration</p>
          <p className="text-xs text-ink-muted">Restricted area</p>
        </div>
      </div>
    );
  }
  if (!org) return null;
  const statusColor = org.status === "verified" ? "bg-emerald" : org.status === "pending" ? "bg-warning" : "bg-danger";
  return (
    <Link href="/app/settings" className="flex items-center gap-3 rounded-lg border border-line bg-canvas px-3 py-2.5 hover:border-emerald/40">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-emerald-50 text-sm font-semibold text-forest">
        {org.name.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{org.name}</p>
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <span aria-hidden className={cn("size-1.5 rounded-full", statusColor)} />
          {org.kind === "business" ? "Food business" : "Recipient"} · {org.status}
        </p>
      </div>
      <ChevronsUpDown className="size-3.5 text-ink-muted" aria-hidden />
    </Link>
  );
}

function UserMenu({ user, variant }: { user: ShellUser; variant: ShellVariant }) {
  const initials = (user.name || user.email).split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2 rounded-full p-0.5 pr-1 outline-offset-2 hover:bg-muted" aria-label="Account menu">
          <span className="grid size-8 place-items-center rounded-full bg-forest text-xs font-semibold text-white">{initials}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium text-ink">{user.name || "Signed in"}</p>
          <p className="truncate text-xs text-ink-muted">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {variant !== "admin" && (
          <DropdownMenuItem asChild>
            <Link href="/app/settings"><Settings className="size-4" aria-hidden /> Settings</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={variant === "admin" ? "/admin/notifications" : "/app/notifications"}><CheckCheck className="size-4" aria-hidden /> Notifications</Link>
        </DropdownMenuItem>
        {user.isAdmin && variant !== "admin" && (
          <DropdownMenuItem asChild>
            <Link href="/admin"><ShieldCheck className="size-4" aria-hidden /> Administration</Link>
          </DropdownMenuItem>
        )}
        {user.isAdmin && variant === "admin" && (
          <DropdownMenuItem asChild>
            <Link href="/app">Back to organization</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full"><LogOut className="size-4" aria-hidden /> Sign out</button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({
  variant,
  user,
  org,
  banner,
  children,
}: {
  variant: ShellVariant;
  user: ShellUser;
  org: ShellOrg | null;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-sidebar lg:flex">
        <div className="flex h-16 items-center px-5">
          <Logo href={variant === "admin" ? "/admin" : "/app"} />
        </div>
        <div className="px-4 pb-4">
          <OrgCard org={org} variant={variant} />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-6">
          <NavList variant={variant} />
        </div>
        <div className="border-t border-line px-5 py-3 text-[0.7rem] leading-relaxed text-ink-muted">
          Food safety remains the responsibility of the donating organization. REPLATE AI does not verify freshness.
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-background/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetHeader className="h-16 justify-center border-b border-line px-5">
                <SheetTitle asChild>
                  <div><Logo href={variant === "admin" ? "/admin" : "/app"} /></div>
                </SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-4 overflow-y-auto p-4">
                <OrgCard org={org} variant={variant} />
                <NavList variant={variant} onNavigate={() => setOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
          <div className="lg:hidden">
            <Logo href={variant === "admin" ? "/admin" : "/app"} className="[&>span:last-child]:hidden sm:[&>span:last-child]:inline" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            {org?.isDemo && (
              <span className="hidden items-center gap-1.5 rounded-full border border-warning/30 bg-warning-50 px-2.5 py-1 text-xs font-medium text-warning sm:inline-flex">
                <FlaskConical className="size-3.5" aria-hidden /> Demo organization · synthetic data
              </span>
            )}
            <NotificationBell allHref={variant === "admin" ? "/admin/notifications" : "/app/notifications"} />
            <UserMenu user={user} variant={variant} />
          </div>
        </header>
        {banner}
        <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

