import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Filter, History, ShieldCheck, Snowflake, Truck } from "lucide-react";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "For recipient organizations",
  description: "Receive surplus food you can actually use — matched to your capacity, dietary needs and handling capabilities.",
};

const FEATURES = [
  { icon: Filter, title: "Only food you can accept", body: "Set the categories you accept, mandatory dietary requirements and allergens you must exclude. Incompatible listings never reach you as recommendations." },
  { icon: Snowflake, title: "Matched to your equipment", body: "Tell us about refrigeration, freezers, hot holding and refrigerated transport. Chilled or frozen food is only matched where it can be kept safely." },
  { icon: CalendarClock, title: "Realistic pickups", body: "Your pickup days, hours and radius decide whether you can collect before the deadline — and how urgent a listing is for you." },
  { icon: Truck, title: "Simple coordination", body: "Accept offers, request available food, schedule the pickup and confirm what you received. Both organizations see the same status." },
  { icon: History, title: "A record of what you received", body: "Every completed donation is recorded with the confirmed quantity, category and business — useful for your own reporting." },
  { icon: ShieldCheck, title: "Verified organizations", body: "Organizations are reviewed by platform administrators before they can exchange food, and issues can be reported at any time." },
];

export default function ForRecipientsPage() {
  return (
    <>
      <PageHero
        eyebrow="For recipient organizations"
        title="Good food, matched to what you can use."
        description="NGOs, community kitchens, shelters, food banks and food recovery organizations use REPLATE AI to find surplus they can safely receive and collect in time."
      >
        <Button asChild className="h-11 px-5">
          <Link href="/signup">Register your organization</Link>
        </Button>
      </PageHero>
      <MarketingSection eyebrow="What you get" title="Less time searching, more food served">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <article key={f.title} className="rounded-2xl border border-line bg-card p-6 shadow-card">
              <f.icon className="size-6 text-emerald" aria-hidden />
              <h3 className="mt-4 font-semibold text-ink">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{f.body}</p>
            </article>
          ))}
        </div>
      </MarketingSection>
      <MarketingSection eyebrow="Privacy" title="Your location stays approximate" className="border-t border-line bg-card">
        <p className="max-w-3xl text-base leading-relaxed text-ink-muted">
          Businesses see your organization name, type, city and an approximate distance — your coordinates are rounded to about one kilometre for matching. Contact details are only shared with a business once you are working together on a donation.
        </p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
