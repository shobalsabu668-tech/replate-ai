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
        description="Food waste figures are easy to inflate. REPLATE AI uses fixed definitions everywhere in the product, keeps estimates apart from verified results and shows the basis of each figure."
      />
      <MarketingSection eyebrow="Definitions" title="The metrics we report">
        <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wider text-ink-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-semibold">Metric</th>
                <th scope="col" className="px-5 py-3 font-semibold">Definition</th>
                <th scope="col" className="hidden px-5 py-3 font-semibold sm:table-cell">Basis</th>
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
            ["Dual confirmation", "A donation counts as redistributed only after the business confirms the handover and the recipient confirms the quantity received. The lower of the two quantities is recorded."],
            ["Counted once", "Each completed donation creates exactly one impact record, enforced by a database constraint, so food can never be double counted."],
            ["Mass and portions stay separate", "Kilograms and portions are reported side by side. Grams convert to kilograms exactly; portions are never converted to weight."],
            ["Estimates stay estimates", "Forecast-based avoidable overproduction is labelled as an estimate and never added to verified totals."],
            ["Observed is not causal", "Changes in recorded waste between two periods are shown only with enough logged days in both, and described as observational."],
            ["No unsupported carbon claims", "REPLATE AI does not report greenhouse-gas savings. We would only add them with a documented, traceable emissions factor and clear limitations."],
          ].map(([title, body]) => (
            <article key={title} className="rounded-2xl border border-line bg-canvas p-6">
              <h3 className="font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
            </article>
          ))}
        </div>
      </MarketingSection>

      <MarketingSection eyebrow="Worked example" title="An illustrative calculation" description="The figures below are invented to show the method. They are not platform data.">
        <div className="max-w-3xl rounded-2xl border border-dashed border-emerald/40 bg-emerald-50/40 p-6 text-sm leading-relaxed text-ink">
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>A cafeteria lists 40 portions of curry and 8 kg of bread over a week. <strong>Listed: 8 kg · 40 portions.</strong></li>
            <li>A shelter accepts 30 portions; the rest of the curry is relisted automatically. <strong>Accepted: 30 portions.</strong></li>
            <li>The shelter confirms receiving 28 portions; the cafeteria confirms 30. <strong>Redistributed: 28 portions</strong> (discrepancy 2).</li>
            <li>The bread is not collected before its deadline. <strong>Expired: 8 kg.</strong></li>
            <li>Predict AI&apos;s recommendations were 6 portions per day below usual preparation for 5 days. <strong>Estimated avoidable overproduction: 30 portions</strong> — reported separately as an estimate.</li>
          </ol>
        </div>
      </MarketingSection>
      <div className="pt-4">
        <CtaBand />
      </div>
    </>
  );
}
