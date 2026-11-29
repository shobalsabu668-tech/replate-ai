import type { Metadata } from "next";
import { BasisBadge, type Basis } from "@/components/common/status";
import { CtaBand, MarketingSection, PageHero } from "@/components/marketing/sections";
import { METRIC_DEFINITIONS } from "@/lib/domain/impact";

export const metadata: Metadata = {
  title: "Impact methodology",
  description: "How REPLATE AI defines and calculates listed, accepted, redistributed and recorded food — and what it does not claim.",
};

const BASIS_MAP: Record<string, Basis> = { recorded: "recorded", verified: "verified", estimated: "estimated", observed: "observed" };

export default function ImpactPage() {
  return (
    <>
      <PageHero
        eyebrow="Impact methodology"
        title="Every number means exactly one thing."
        description="Food waste numbers are easy to exaggerate. REPLATE AI uses the same fixed definitions everywhere, keeps estimates apart from confirmed results, and shows where each number comes from."
      />
      <MarketingSection eyebrow="Definitions" title="What we count">
        <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wider text-ink-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">Number</th>
                <th scope="col" className="px-5 py-3 font-semibold">What it means</th>
                <th scope="col" className="hidden px-5 py-3 font-semibold sm:table-cell">Based on</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Object.values(METRIC_DEFINITIONS).map((m) => (
                <tr key={m.label} className="align-top">
                  <th scope="row" className="px-5 py-4 font-semibold text-ink">
                    {m.label}
                    <div className="mt-1 sm:hidden"><BasisBadge basis={BASIS_MAP[m.basis]} /></div>
                  </th>
                  <td className="px-5 py-4 leading-relaxed text-ink-muted">{m.definition}</td>
                  <td className="hidden px-5 py-4 sm:table-cell"><BasisBadge basis={BASIS_MAP[m.basis]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </MarketingSection>

      <MarketingSection eyebrow="Rules" title="How we keep the numbers honest" className="border-y border-line bg-card">
        <div className="grid gap-5 md:grid-cols-2">
          {[
            ["Both sides confirm", "A donation only counts once the kitchen confirms the handover and the group confirms how much it received. The smaller of the two amounts is recorded."],
            ["Counted once", "Each completed donation creates exactly one record, and the database enforces it, so food is never counted twice."],
            ["Kilos and portions stay separate", "Kilograms and portions are shown side by side. Grams become kilograms exactly. Portions are never turned into a weight."],
            ["Estimates stay estimates", "Food you could avoid cooking, worked out from forecasts, is labelled an estimate and never added to confirmed totals."],
            ["A change isn't proof", "Changes in recorded waste between two periods are only shown when both have enough logged days, and they describe what was seen, not proof of why."],
            ["No made-up carbon claims", "REPLATE AI does not report carbon savings. We would only add them with a documented, checkable way to work them out, and clear limits."],
          ].map(([title, body]) => (
            <article key={title} className="rounded-2xl border border-line bg-canvas p-6">
              <h3 className="font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
            </article>
          ))}
        </div>
      </MarketingSection>

      <MarketingSection eyebrow="Worked example" title="A worked example" description="These numbers are made up to show the method. They are not platform data.">
        <div className="max-w-3xl rounded-2xl border border-dashed border-emerald/40 bg-emerald-50/40 p-6 text-sm leading-relaxed text-ink">
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>A cafeteria posts 40 portions of curry and 8 kg of bread over a week. <strong>Listed: 8 kg · 40 portions.</strong></li>
            <li>A shelter accepts 30 portions. The rest of the curry is posted again automatically. <strong>Accepted: 30 portions.</strong></li>
            <li>The shelter confirms it received 28 portions; the cafeteria confirms it handed over 30. <strong>Redistributed: 28 portions</strong> (a difference of 2).</li>
            <li>The bread is not collected before its deadline. <strong>Expired: 8 kg.</strong></li>
            <li>Predict AI suggested making 6 fewer portions per day than usual, for 5 days. <strong>Estimated avoidable overproduction: 30 portions</strong>, reported separately as an estimate.</li>
          </ol>
        </div>
      </MarketingSection>
      <div className="pt-4">
        <CtaBand />
      </div>
    </>
  );
}
