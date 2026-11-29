import type { Metadata } from "next";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";

export const metadata: Metadata = {
  title: "About",
  description: "Why REPLATE AI exists and the principles it is built on.",
};

const PRINCIPLES = [
  ["Prevent first, then share", "The easiest food to save is food that was never cooked. Forecasting comes first; sharing handles what's left."],
  ["Honest numbers", "We don't make up impact. Confirmed, recorded, estimated and made-up demo figures are labelled as such, everywhere."],
  ["Safety stays with people", "AI suggests, people decide. Kitchens stay responsible for food safety, and groups choose what they accept."],
  ["Private by design", "Group locations are approximate, contact details are only shared between organizations working together, and each organization's own data stays private to it."],
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About REPLATE AI"
        title="Helping good food reach people instead of the bin."
        description="REPLATE AI was built for Arbiter Hacks V1, in the Rethinking Waste theme track. It tackles two linked problems: kitchens cooking more than they need, and leftover food not reaching groups that could use it before it has to be thrown away."
      />
      <MarketingSection eyebrow="Principles" title="What we will and won't do">
        <div className="grid gap-5 md:grid-cols-2">
          {PRINCIPLES.map(([title, body]) => (
            <article key={title} className="rounded-2xl border border-line bg-card p-6 shadow-card">
              <h3 className="font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
            </article>
          ))}
        </div>
      </MarketingSection>
      <MarketingSection eyebrow="Status" title="A working prototype, honestly described" className="border-t border-line bg-card">
        <p className="max-w-3xl text-base leading-relaxed text-ink-muted">
          REPLATE AI is a hackathon project. It has no business partners, pilots or certifications, and all demo organizations and data in it are made up and clearly labelled. Success would be measured by confirmed donations, less recorded waste over comparable periods, and how often leftover food finds a home before its deadline.
        </p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
