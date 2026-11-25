import Link from "next/link";
import { ArrowRight, BadgeCheck, LineChart, ShieldCheck, Target } from "lucide-react";
import { FadeIn } from "@/components/marketing/fade-in";
import { HeroVisual } from "@/components/marketing/hero-visual";
import { MotionEntrance } from "@/components/marketing/motion-entrance";
import { AudienceSplit, CtaBand, MarketingSection, ModuleGrid, PROBLEMS, StepsGrid } from "@/components/marketing/sections";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="bg-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:px-8 lg:pb-28">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald/20 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <span aria-hidden className="size-1.5 rounded-full bg-emerald" /> AI for food waste prevention & redistribution
            </p>
            <h1 className="mt-6 text-[2.6rem] font-semibold leading-[1.05] text-forest sm:text-6xl">
              Food deserves a future beyond the plate.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
              REPLATE AI helps food businesses prevent unnecessary waste, connect surplus food with suitable organizations and measure the impact of every successful recovery.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild className="h-11 px-5 text-[0.95rem]">
                <Link href="/signup">
                  Start reducing waste <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-11 px-5 text-[0.95rem]">
                <Link href="/how-it-works">Explore how it works</Link>
              </Button>
            </div>
            <ul className="mt-10 grid max-w-xl gap-3 text-sm text-ink sm:grid-cols-3">
              {[
                { icon: LineChart, text: "Leakage-free demand forecasts" },
                { icon: Target, text: "Explainable recipient matching" },
                { icon: BadgeCheck, text: "Dual-confirmed impact records" },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-emerald" aria-hidden /> {text}
                </li>
              ))}
            </ul>
          </div>
          <MotionEntrance>
            <HeroVisual />
          </MotionEntrance>
        </div>
      </section>

      {/* Problem */}
      <MarketingSection
        eyebrow="The problem"
        title="Food is wasted twice: once when too much is made, and again when surplus can't find a home."
        description="Food waste in kitchens and dining halls is rarely one failure. It's a chain of small, invisible ones."
        className="border-t border-line bg-card"
      >
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PROBLEMS.map((p, i) => (
            <FadeIn key={p.title} delay={i * 0.05}>
              <article className="h-full rounded-2xl border border-line bg-canvas p-6">
                <p.icon className="size-6 text-emerald" aria-hidden />
                <h3 className="mt-4 font-semibold text-ink">{p.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{p.body}</p>
              </article>
            </FadeIn>
          ))}
        </div>
      </MarketingSection>

      {/* Product */}
      <MarketingSection
        id="product"
        eyebrow="The platform"
        title="Four intelligence modules. One coordinated workflow."
        description="Prevent surplus where possible. Redistribute suitable surplus when prevention is no longer possible. Measure what actually happened."
      >
        <ModuleGrid />
      </MarketingSection>

      {/* How it works */}
      <MarketingSection
        eyebrow="How it works"
        title="From the kitchen pass to a confirmed handover."
        className="border-y border-line bg-card"
      >
        <StepsGrid compact />
        <div className="mt-8">
          <Button asChild variant="outline" className="h-10 px-4">
            <Link href="/how-it-works">
              See the full workflow <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </MarketingSection>

      {/* Audiences */}
      <MarketingSection eyebrow="Built for both sides" title="One platform for the people who make food and the people who share it.">
        <AudienceSplit />
      </MarketingSection>

      {/* Impact */}
      <MarketingSection
        eyebrow="Impact you can defend"
        title="We separate what was listed from what was actually rescued."
        description="Listed food is not rescued food. REPLATE AI only counts redistribution when both the business and the recipient confirm the handover — and labels every estimate as an estimate."
        className="border-t border-line bg-card"
      >
        <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
          <div className="rounded-2xl border border-line bg-canvas p-6">
            <p className="text-sm font-semibold text-ink">How a donation is counted</p>
            <ol className="mt-4 flex flex-col gap-3 text-sm">
              {[
                ["Listed", "Published as surplus — not counted as rescued"],
                ["Accepted", "A recipient committed — still not counted"],
                ["Collected", "The recipient confirms the quantity received"],
                ["Redistributed", "The business confirms too → one verified impact record"],
              ].map(([label, text], i) => (
                <li key={label} className="flex gap-3">
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${i === 3 ? "bg-emerald text-white" : "bg-muted text-ink-muted"}`}>{i + 1}</span>
                  <span>
                    <span className="font-semibold text-ink">{label}.</span> <span className="text-ink-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl border border-dashed border-emerald/40 bg-emerald-50/50 p-6">
            <p className="flex items-center gap-2 text-sm font-semibold text-forest">
              <ShieldCheck className="size-4 text-emerald" aria-hidden /> Example calculation (illustrative, not platform data)
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink">
              A bakery lists <strong>12 kg</strong> of bread. A food bank accepts it and later confirms receiving <strong>11.5 kg</strong>; the bakery confirms handing over <strong>12 kg</strong>.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink">
              REPLATE AI records <strong>11.5 kg redistributed</strong> — the lower confirmed quantity — and notes a 0.5 kg discrepancy. The donation is counted exactly once.
            </p>
            <Link href="/impact" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline">
              Read the impact methodology <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </MarketingSection>

      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
