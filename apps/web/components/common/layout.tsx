import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { BasisBadge, type Basis } from "./status";

export function PageHeader({
  title,
  description,
  actions,
  back,
  eyebrow,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  eyebrow?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-forest">
            <ChevronLeft className="size-4" aria-hidden /> {back.label}
          </Link>
        )}
        {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold text-ink sm:text-[1.7rem]">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("min-w-0 rounded-xl border border-line bg-card shadow-card", className)}>
      {(title || actions) && (
        <header className="flex flex-col gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {title && <h2 className="text-[0.95rem] font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-[0.8rem] leading-relaxed text-ink-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  basis,
  href,
  emphasis = false,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: LucideIcon;
  basis?: Basis;
  href?: string;
  emphasis?: boolean;
}) {
  const body = (
    <div
      className={cn(
        "flex h-full flex-col justify-between gap-3 rounded-xl border p-4 shadow-card transition-colors",
        emphasis ? "border-forest bg-forest text-white" : "border-line bg-card",
        href && !emphasis && "hover:border-emerald/40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={cn("text-[0.8rem] font-medium", emphasis ? "text-white/75" : "text-ink-muted")}>{label}</span>
        {Icon && (
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", emphasis ? "bg-white/10 text-lime" : "bg-emerald-50 text-emerald-700")}>
            <Icon className="size-4" aria-hidden />
          </span>
        )}
      </div>
      <div>
        <div className={cn("tabular text-[1.6rem] font-semibold leading-none tracking-tight", emphasis ? "text-white" : "text-ink")}>{value}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {basis && <BasisBadge basis={basis} className={emphasis ? "bg-white/10 text-lime" : undefined} />}
          {sub && <span className={cn("text-xs", emphasis ? "text-white/70" : "text-ink-muted")}>{sub}</span>}
        </div>
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-xl outline-offset-2">
      {body}
    </Link>
  ) : (
    body
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-canvas/60 px-6 py-10 text-center", className)}>
      {Icon && (
        <span className="mb-3 grid size-10 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function KeyValue({ items, className }: { items: Array<{ label: string; value: React.ReactNode }>; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs font-medium text-ink-muted">{item.label}</dt>
          <dd className="mt-0.5 break-words text-sm text-ink">{item.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({
  tone = "info",
  title,
  children,
  icon: Icon,
  action,
  className,
}: {
  tone?: "info" | "warning" | "danger" | "success" | "neutral";
  title?: React.ReactNode;
  children?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  className?: string;
}) {
  const tones = {
    info: "border-info/20 bg-info-50 text-info",
    warning: "border-warning/25 bg-warning-50 text-warning",
    danger: "border-danger/20 bg-danger-50 text-danger",
    success: "border-emerald/25 bg-emerald-50 text-emerald-700",
    neutral: "border-line bg-muted text-ink",
  } as const;
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-center", tones[tone], className)}>
      <div className="flex min-w-0 flex-1 gap-3">
        {Icon && <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />}
        <div className="min-w-0 text-sm">
          {title && <p className="font-semibold">{title}</p>}
          {children && <div className="leading-relaxed text-ink/80">{children}</div>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
