import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Camera,
  ClipboardList,
  HandHeart,
  Handshake,
  PackageCheck,
  Route,
  ShieldCheck,
  Target,
  TrendingUp,
  Unplug,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FadeIn } from "./fade-in";

export function MarketingSection({
  id,
  eyebrow,
  title,
  description,
  children,
  className,
  align = "left",
}: {
  id?: string;
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  align?: "left" | "center";
}) {
  return (
    <section id={id} className={cn("scroll-mt-20 py-16 sm:py-24", className)}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <FadeIn className={cn("max-w-3xl", align === "center" && "mx-auto text-center")}>
          {eyebrow && <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">{eyebrow}</p>}
          <h2 className="mt-2 text-3xl font-semibold text-forest sm:text-4xl">{title}</h2>
          {description && <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">{description}</p>}
        </FadeIn>
        {children && <div className="mt-12">{children}</div>}
      </div>
    </section>
  );
}

export const PROBLEMS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: UtensilsCrossed,
    title: "Unnecessary food production",
    body: "Kitchens plan preparation from habit and intuition. Without demand forecasts, “just in case” quantities become routine surplus.",
  },
  {
    icon: PackageCheck,
    title: "Surplus food goes unclaimed",
    body: "Good food is discarded because the right recipient doesn't hear about it in time, or can't collect it before it must be thrown away.",
  },
  {
    icon: Unplug,
    title: "Fragmented donation coordination",
    body: "Phone calls, messages and spreadsheets don't track capacity, dietary needs, handling requirements or who confirmed what.",
  },
  {
    icon: ClipboardList,
    title: "Little measurable data",
    body: "Without consistent records of preparation, waste and confirmed handovers, nobody can say what actually changed — or prove it.",
  },
];

export const MODULES: { icon: LucideIcon; name: string; tagline: string; body: string; points: string[] }[] = [
  {
    icon: TrendingUp,
    name: "Predict AI",
    tagline: "Demand forecasting",
    body: "Learns each menu item's demand pattern from your history and recommends how much to prepare.",
    points: [
      "Baseline, linear regression and random forest compared on held-out recent days",
      "A model is used only if it beats the transparent baseline",
      "Uncertainty from measured forecast error — never an arbitrary confidence score",
    ],
  },
  {
    icon: Camera,
    name: "Classify AI",
    tagline: "Listing assistance",
    body: "Turns what you type — and, when configured, a photo — into a structured listing you review and confirm.",
    points: [
      "Suggests category, tags and a draft description",
      "Highlights likely allergens from your ingredient text",
      "Never infers freshness or safety from a photo",
    ],
  },
  {
    icon: Target,
    name: "Match AI",
    tagline: "Recipient recommendation",
    body: "Filters out recipients who can't safely take the food, then ranks the rest with an explainable score.",
    points: [
      "Hard rules first: verification, capacity, dietary, allergens, cold chain, deadline",
      "S = 0.30 Capacity + 0.25 Urgency + 0.20 Distance + 0.15 Category + 0.10 Handling",
      "Every score comes with plain-language reasons",
    ],
  },
  {
    icon: BarChart3,
    name: "Impact Intelligence",
    tagline: "Verified measurement",
    body: "Separates what was listed, accepted and actually handed over, so reported impact means something.",
    points: [
      "Redistribution counts only after both parties confirm the handover",
      "Estimates are labelled and never added to verified totals",
      "No unsupported carbon claims",
    ],
  },
];

export const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: ClipboardList, title: "Record food and demand", body: "Upload a CSV of past preparation and demand, or log it daily. Record waste with a reason." },
  { icon: TrendingUp, title: "Forecast preparation", body: "Predict AI estimates tomorrow's demand per item and recommends a preparation quantity." },
  { icon: PackageCheck, title: "Register suitable surplus", body: "List what's left with quantity, deadline, storage, dietary and allergen details." },
  { icon: Route, title: "Discover compatible recipients", body: "Match AI ranks eligible, verified organizations and explains why each is a fit." },
  { icon: Handshake, title: "Confirm collection", body: "Offer or accept, schedule the pickup, and both sides confirm the handover quantity." },
  { icon: ShieldCheck, title: "Measure the outcome", body: "Confirmed handovers become impact records; analytics show waste trends and results." },
];

export function ModuleGrid() {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {MODULES.map((m, i) => (
        <FadeIn key={m.name} delay={i * 0.05}>
          <article className="flex h-full flex-col rounded-2xl border border-line bg-card p-6 shadow-card">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-forest text-lime">
                <m.icon className="size-5" aria-hidden />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-forest">{m.name}</h3>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">{m.tagline}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-ink-muted">{m.body}</p>
            <ul className="mt-4 flex flex-col gap-2">
              {m.points.map((p) => (
                <li key={p} className="flex gap-2 text-sm text-ink">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald" />
                  {p}
                </li>
              ))}
            </ul>
          </article>
        </FadeIn>
      ))}
    </div>
  );
}

export function StepsGrid({ compact = false }: { compact?: boolean }) {
  return (
    <ol className={cn("grid gap-4", compact ? "sm:grid-cols-2 lg:grid-cols-3" : "md:grid-cols-2 lg:grid-cols-3")}>
      {STEPS.map((s, i) => (
        <FadeIn key={s.title} delay={i * 0.04}>
          <li className="relative flex h-full gap-4 rounded-2xl border border-line bg-card p-5 shadow-card">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-sm font-semibold text-forest tabular">
              {String(i + 1).padStart(2, "0")}
            </span>
            <div>
              <h3 className="flex items-center gap-2 font-semibold text-ink">
                <s.icon className="size-4 text-emerald" aria-hidden /> {s.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{s.body}</p>
            </div>
          </li>
        </FadeIn>
      ))}
    </ol>
  );
}

export function AudienceSplit() {
  const audiences = [
    {
      href: "/for-businesses",
      icon: UtensilsCrossed,
      title: "For food businesses",
      body: "Restaurants, cafeterias, university dining, hotels, hostels, bakeries and caterers.",
      points: ["Forecast demand and prepare less surplus", "List surplus in minutes with assisted details", "See ranked, explainable recipient matches", "Track waste and verified redistribution"],
      cta: "Explore for businesses",
    },
    {
      href: "/for-recipients",
      icon: HandHeart,
      title: "For recipient organizations",
      body: "NGOs, community kitchens, shelters, food banks and food recovery organizations.",
      points: ["Only see food you can safely accept", "Set capacity, dietary and handling needs once", "Accept offers and schedule pickups", "Keep an auditable record of what you received"],
      cta: "Explore for recipients",
    },
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {audiences.map((a, i) => (
        <FadeIn key={a.title} delay={i * 0.06}>
          <article className={cn("flex h-full flex-col rounded-2xl p-7", i === 0 ? "bg-forest text-white" : "border border-line bg-card shadow-card")}>
            <a.icon className={cn("size-7", i === 0 ? "text-lime" : "text-emerald")} aria-hidden />
            <h3 className={cn("mt-4 text-2xl font-semibold", i === 0 ? "text-white" : "text-forest")}>{a.title}</h3>
            <p className={cn("mt-2 text-sm leading-relaxed", i === 0 ? "text-white/75" : "text-ink-muted")}>{a.body}</p>
            <ul className="mt-5 flex flex-1 flex-col gap-2.5">
              {a.points.map((p) => (
                <li key={p} className={cn("flex gap-2.5 text-sm", i === 0 ? "text-white" : "text-ink")}>
                  <ShieldCheck className={cn("mt-0.5 size-4 shrink-0", i === 0 ? "text-lime" : "text-emerald")} aria-hidden /> {p}
                </li>
              ))}
            </ul>
            <Button asChild variant={i === 0 ? "secondary" : "default"} className="mt-6 h-10 w-fit px-4">
              <Link href={a.href}>
                {a.cta} <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </article>
        </FadeIn>
      ))}
    </div>
  );
}

export function CtaBand({ title = "Start turning surplus into measurable impact.", body }: { title?: string; body?: string }) {
  return (
    <section className="px-4 pb-20 sm:px-6 lg:px-8">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-3xl bg-forest px-6 py-14 text-center sm:px-12">
        <div aria-hidden className="bg-grid absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
        <div className="relative">
          <h2 className="mx-auto max-w-2xl text-3xl font-semibold text-white sm:text-4xl">{title}</h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-white/75">
            {body ?? "Create your organization in a few minutes. Organizations are verified before they can exchange food on the platform."}
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild className="h-11 bg-lime px-5 text-forest hover:bg-lime/90">
              <Link href="/signup">Start reducing waste</Link>
            </Button>
            <Button asChild variant="outline" className="h-11 border-white/30 bg-transparent px-5 text-white hover:bg-white/10 hover:text-white">
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, title, description, children }: { eyebrow: string; title: React.ReactNode; description: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="border-b border-line bg-card">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <FadeIn className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">{eyebrow}</p>
          <h1 className="mt-3 text-4xl font-semibold text-forest sm:text-5xl">{title}</h1>
          <p className="mt-5 text-lg leading-relaxed text-ink-muted">{description}</p>
          {children && <div className="mt-8">{children}</div>}
        </FadeIn>
      </div>
    </section>
  );
}
