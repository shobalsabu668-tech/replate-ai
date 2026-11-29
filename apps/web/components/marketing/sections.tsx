import { ClipboardList, Handshake, PackageCheck, Route, ShieldCheck, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FadeIn } from "./fade-in";
import { MkButton } from "./mk-button";
import { PlateRing } from "./plate-ring";

/**
 * Shared building blocks for the public subpages, in the home page's visual
 * language: a dark stage band to open (the header is transparent over it),
 * paper sections for reading, and a closing stage panel.
 */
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
    <section id={id} className={cn("scroll-mt-20 py-20 sm:py-28", className)}>
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <FadeIn className={cn("max-w-3xl", align === "center" && "mx-auto text-center")}>
          {eyebrow && <p className="mk-eyebrow text-emerald-700">{eyebrow}</p>}
          <h2 className="font-display text-display-md mt-4 text-balance text-forest">{title}</h2>
          {description && <p className="mt-5 text-base leading-relaxed text-paper-ink-muted sm:text-lg">{description}</p>}
        </FadeIn>
        {children && <div className="mt-12">{children}</div>}
      </div>
    </section>
  );
}

export const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: ClipboardList, title: "Add your numbers", body: "Upload a spreadsheet of what you made and what was eaten, or log it each day. Note any waste, and why." },
  { icon: TrendingUp, title: "Get a cooking plan", body: "Predict AI estimates tomorrow's demand for each dish and suggests how much to make." },
  { icon: PackageCheck, title: "Post what's left", body: "Add the amount, the pickup deadline, how to store it, and diet and allergen details." },
  { icon: Route, title: "Find the right group", body: "Match AI ranks approved groups that can take the food, and explains why each one fits." },
  { icon: Handshake, title: "Hand it over", body: "Offer or accept, book a pickup, and both sides confirm how much changed hands." },
  { icon: ShieldCheck, title: "See the results", body: "Confirmed handovers are counted as impact. Charts show your waste trends and results." },
];

export function StepsGrid() {
  return (
    <ol className="grid border-t border-forest/15 md:grid-cols-2 lg:grid-cols-3">
      {STEPS.map((s, i) => (
        <li key={s.title} className="reveal border-b border-forest/10 py-8 md:pr-10">
          <span className="flex items-center gap-3 font-mono text-xs text-emerald-700">
            {String(i + 1).padStart(2, "0")}
            <s.icon className="size-4" aria-hidden />
          </span>
          <h3 className="mt-4 font-display text-2xl text-forest">{s.title}</h3>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-paper-ink-muted">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}

export function CtaBand({ title = "Give your leftover food somewhere to go.", body }: { title?: string; body?: string }) {
  return (
    <section className="px-3 pb-20 sm:px-8">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[1.75rem] bg-stage-950 px-6 py-16 text-porcelain sm:px-14 sm:py-20">
        <div aria-hidden className="stage-backdrop absolute inset-0" />
        <PlateRing closed className="pointer-events-none absolute -right-24 -top-28 size-[26rem] text-lime/20 sm:size-[30rem]" />
        <div className="relative max-w-2xl">
          <p className="mk-eyebrow text-lime">Close the loop</p>
          <h2 className="font-display text-display-md mt-4 text-balance text-porcelain">{title}</h2>
          <p className="mt-5 max-w-xl leading-relaxed text-porcelain/75">
            {body ?? "Sign up in a few minutes. Every organization is checked before it can give or receive food."}
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <MkButton href="/signup" size="lg" arrow>
              Start reducing waste
            </MkButton>
            <MkButton href="/login" size="lg" variant="line-light">
              Log in
            </MkButton>
          </div>
        </div>
      </div>
    </section>
  );
}

export function PageHero({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: React.ReactNode;
  description: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative overflow-hidden bg-stage-950 text-porcelain">
      <div aria-hidden className="stage-backdrop absolute inset-0" />
      <PlateRing className="pointer-events-none absolute -right-28 top-1/2 size-[30rem] -translate-y-1/2 text-lime/15 sm:-right-16 sm:size-[36rem]" />
      <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-32 sm:px-8 sm:pb-24 sm:pt-44">
        <FadeIn className="max-w-3xl">
          <p className="mk-eyebrow text-lime">{eyebrow}</p>
          <h1 className="font-display text-display-lg mt-5 text-balance text-porcelain">{title}</h1>
          <div className="mt-6 max-w-2xl text-lg leading-relaxed text-porcelain/75">{description}</div>
          {children && <div className="mt-9">{children}</div>}
        </FadeIn>
      </div>
    </section>
  );
}
