import { CheckCircle2, CircleDashed, FlaskConical, Gauge, ShieldCheck } from "lucide-react";
import { DONATION_STATUS_META, OFFER_STATUS_META, type DonationStatus, type OfferStatus } from "@/lib/domain/donation-lifecycle";
import { LISTING_STATUS_META, type ListingStatus } from "@/lib/domain/listing-lifecycle";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-muted text-ink-muted ring-line",
  info: "bg-info-50 text-info ring-info/20",
  success: "bg-emerald-50 text-emerald-700 ring-emerald/20",
  warning: "bg-warning-50 text-warning ring-warning/25",
  danger: "bg-danger-50 text-danger ring-danger/20",
  brand: "bg-lime-50 text-forest ring-lime",
};

const DOT_CLASSES: Record<Tone, string> = {
  neutral: "bg-ink-muted/60",
  info: "bg-info",
  success: "bg-emerald",
  warning: "bg-warning",
  danger: "bg-danger",
  brand: "bg-emerald",
};

export function Pill({ tone = "neutral", children, className, dot = true }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONE_CLASSES[tone], className)}>
      {dot && <span aria-hidden className={cn("size-1.5 rounded-full", DOT_CLASSES[tone])} />}
      {children}
    </span>
  );
}

export function ListingStatusBadge({ status }: { status: ListingStatus | string }) {
  const meta = LISTING_STATUS_META[status as ListingStatus] ?? { label: status, tone: "neutral" as Tone };
  return <Pill tone={meta.tone}>{meta.label}</Pill>;
}

export function DonationStatusBadge({ status }: { status: DonationStatus | string }) {
  const meta = DONATION_STATUS_META[status as DonationStatus] ?? { label: status, tone: "neutral" as Tone };
  return <Pill tone={meta.tone}>{meta.label}</Pill>;
}

export function OfferStatusBadge({ status }: { status: OfferStatus | string }) {
  const meta = OFFER_STATUS_META[status as OfferStatus] ?? { label: status, tone: "neutral" as Tone };
  return <Pill tone={meta.tone}>{meta.label}</Pill>;
}

const ORG_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Pending verification", tone: "warning" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Not approved", tone: "danger" },
  suspended: { label: "Suspended", tone: "danger" },
};

export function OrgStatusBadge({ status }: { status: string }) {
  const meta = ORG_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Pill tone={meta.tone}>{meta.label}</Pill>;
}

export type Basis = "verified" | "recorded" | "estimated" | "synthetic" | "observed";

const BASIS: Record<Basis, { label: string; icon: typeof ShieldCheck; className: string; title: string }> = {
  verified: { label: "Verified", icon: ShieldCheck, className: "text-emerald-700 bg-emerald-50", title: "Confirmed by both organizations at handover" },
  recorded: { label: "Recorded", icon: CheckCircle2, className: "text-ink-muted bg-muted", title: "Recorded directly in the platform" },
  estimated: { label: "Estimate", icon: Gauge, className: "text-info bg-info-50", title: "Model-based estimate — not a measured outcome" },
  observed: { label: "Observed", icon: CircleDashed, className: "text-warning bg-warning-50", title: "Observational comparison — does not prove causation" },
  synthetic: { label: "Synthetic data", icon: FlaskConical, className: "text-warning bg-warning-50", title: "Computed from synthetic demo data" },
};

export function BasisBadge({ basis, className }: { basis: Basis; className?: string }) {
  const b = BASIS[basis];
  const Icon = b.icon;
  return (
    <span title={b.title} className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.7rem] font-medium uppercase tracking-wide", b.className, className)}>
      <Icon className="size-3" aria-hidden />
      {b.label}
    </span>
  );
}
