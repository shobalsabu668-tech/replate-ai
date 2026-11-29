import type { Metadata } from "next";
import { BarChart3, Camera, ClipboardList, Sparkles, Target, TrendingUp } from "lucide-react";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";
import { MkButton } from "@/components/marketing/mk-button";

export const metadata: Metadata = {
  title: "For food businesses",
  description: "Forecast demand, list surplus quickly and redistribute it to verified recipients — with impact you can report.",
};

const FEATURES = [
  { icon: TrendingUp, title: "Cook closer to real demand", body: "Upload what you made and sold before, or log it each day. Predict AI suggests how much of each dish to make, plus a safety margin based on how far off it has been." },
  { icon: ClipboardList, title: "Know where waste comes from", body: "Log thrown-away food with a reason: made too much, spoiled, unsold, prep waste and more. Daily, weekly and monthly reports show the pattern." },
  { icon: Camera, title: "Post leftovers in minutes", body: "Enter what you have, the deadline, how to store it, and allergens. Classify AI suggests a food type, tags and a description you can edit before posting." },
  { icon: Target, title: "Reach the right group", body: "See which approved groups can safely take the food before your deadline, ranked with a score that explains itself. You choose who gets an offer." },
  { icon: BarChart3, title: "Report what really happened", body: "Food only counts as shared once both sides confirm the handover, so your numbers hold up when someone checks." },
  { icon: Sparkles, title: "Ask questions about your data", body: "Ask the AI Analyst things like “which weekdays have the most leftovers?” It answers using only your organization's records, and shows where each answer came from." },
];

export default function ForBusinessesPage() {
  return (
    <>
      <PageHero
        eyebrow="For food businesses"
        title="Make less waste. Rescue the rest."
        description="Restaurants, cafeterias, university dining halls, hotels, hostels, bakeries and caterers can use REPLATE AI to plan how much to cook and share what's left."
      >
        <MkButton href="/signup" size="lg" arrow>
          Create a business account
        </MkButton>
      </PageHero>
      <MarketingSection eyebrow="What you get" title="Everything from the kitchen to a confirmed handover">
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
      <MarketingSection eyebrow="Your responsibility" title="You stay in control of food safety" className="border-t border-line bg-card">
        <p className="max-w-3xl text-base leading-relaxed text-ink-muted">
          REPLATE AI never decides whether food is safe to eat. Before posting, you confirm the allergen information, and that the food was made, stored and handled following the rules that apply to you. Photo help only suggests a food type and description. It never judges freshness, contamination or allergens.
        </p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
