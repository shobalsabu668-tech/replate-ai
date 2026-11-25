import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Camera, ClipboardList, Sparkles, Target, TrendingUp } from "lucide-react";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "For food businesses",
  description: "Forecast demand, list surplus quickly and redistribute it to verified recipients — with impact you can report.",
};

const FEATURES = [
  { icon: TrendingUp, title: "Prepare closer to real demand", body: "Upload past preparation and sales or log them daily. Predict AI recommends quantities per menu item, with a safety buffer sized from its measured error." },
  { icon: ClipboardList, title: "Know where waste comes from", body: "Log discarded food with a reason — overproduction, spoilage, unsold food, preparation waste. Daily, weekly and monthly reports show the pattern." },
  { icon: Camera, title: "List surplus in minutes", body: "Enter what you have, its deadline, storage and allergens. Classify AI suggests a category, tags and description you can edit before publishing." },
  { icon: Target, title: "Reach the right recipient", body: "See which verified organizations can safely take the food before your deadline, ranked with an explainable score. You choose who receives an offer." },
  { icon: BarChart3, title: "Report what actually happened", body: "Redistribution is counted only after both sides confirm the handover, so your numbers stand up to scrutiny." },
  { icon: Sparkles, title: "Ask your data", body: "The AI Analyst answers questions such as “which weekdays generate the most surplus?” using only your organization's records, with references." },
];

export default function ForBusinessesPage() {
  return (
    <>
      <PageHero
        eyebrow="For food businesses"
        title="Make less waste. Rescue the rest."
        description="Restaurants, cafeterias, university dining, hotels, hostels, bakeries, caterers and food service providers use REPLATE AI to plan preparation and redistribute what's left."
      >
        <Button asChild className="h-11 px-5">
          <Link href="/signup">Create a business account</Link>
        </Button>
      </PageHero>
      <MarketingSection eyebrow="What you get" title="Everything between the kitchen and a confirmed handover">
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
          REPLATE AI never decides whether food is safe to eat. Before publishing, you confirm the allergen information and that the food has been prepared, stored and handled in line with the regulations that apply to you. Photo assistance only suggests a category and description — it never judges freshness, contamination or allergens.
        </p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
