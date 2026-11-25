import type { Metadata } from "next";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";

export const metadata: Metadata = {
  title: "About",
  description: "Why REPLATE AI exists and the principles it is built on.",
};

const PRINCIPLES = [
  ["Prevention before redistribution", "The best surplus is the surplus that was never made. Forecasting comes first; redistribution handles what prevention cannot."],
  ["Truthful measurement", "We don't invent impact. Verified, recorded, estimated and synthetic figures are labelled as such, everywhere."],
  ["Safety stays with people", "AI suggests; people decide. Businesses remain responsible for food safety, and recipients choose what they accept."],
  ["Privacy by design", "Recipient locations are approximate, contact details are shared only between organizations working together, and private operational data stays within each organization."],
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About REPLATE AI"
        title="A coordination layer for food that shouldn't be wasted."
        description="REPLATE AI was built for Arbiter Hacks V1 in the Rethinking Waste theme track. It targets two connected problems: food businesses preparing more than they need, and surplus food failing to reach organizations that can use it before it must be discarded."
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
          REPLATE AI is a hackathon project. It has no commercial partners, pilots or certifications, and any demonstration organizations and data in the product are synthetic and clearly labelled. Success would be measured by verified redistribution, reductions in recorded waste over comparable periods, and how often surplus is allocated before its deadline.
        </p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
