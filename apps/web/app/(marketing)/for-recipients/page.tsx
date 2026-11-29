import type { Metadata } from "next";
import { CalendarClock, Filter, History, ShieldCheck, Snowflake, Truck } from "lucide-react";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";
import { MkButton } from "@/components/marketing/mk-button";

export const metadata: Metadata = {
  title: "For recipient organizations",
  description: "Receive surplus food you can actually use — matched to your capacity, dietary needs and handling capabilities.",
};

const FEATURES = [
  { icon: Filter, title: "Only food you can take", body: "Choose the kinds of food you accept, the diet rules you must follow and the allergens you must avoid. Food that doesn't fit is never suggested to you." },
  { icon: Snowflake, title: "Matched to your equipment", body: "Tell us about your fridges, freezers, hot-holding equipment and cold transport. Chilled or frozen food is only matched with you if you can keep it safe." },
  { icon: CalendarClock, title: "Pickups that work", body: "Your pickup days, hours and travel distance decide whether you can collect before the deadline, and how urgent each offer is for you." },
  { icon: Truck, title: "Simple to arrange", body: "Accept offers, ask for available food, book the pickup and confirm what you received. Both sides see the same status." },
  { icon: History, title: "A record of what you received", body: "Every completed donation is saved with the confirmed amount, the type of food and who gave it, which helps with your own reports." },
  { icon: ShieldCheck, title: "Checked organizations", body: "Platform admins check every organization before it can give or receive food, and you can report a problem at any time." },
];

export default function ForRecipientsPage() {
  return (
    <>
      <PageHero
        eyebrow="For recipient organizations"
        title="Good food, matched to what you can use."
        description="NGOs, community kitchens, shelters, food banks and food rescue groups can use REPLATE AI to find extra food they can safely take and collect in time."
      >
        <MkButton href="/signup" size="lg" arrow>
          Register your organization
        </MkButton>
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
          Kitchens see your organization&apos;s name, type, city and a rough distance. Your exact location is rounded to about one kilometre for matching. Contact details are only shared with a kitchen once you are working together on a donation.
        </p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
