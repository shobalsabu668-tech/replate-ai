import type { Metadata } from "next";
import { CtaBand, MarketingSection, PageHero, StepsGrid } from "@/components/marketing/sections";
import { DEFAULT_MATCH_WEIGHTS, WEIGHT_LABELS, WEIGHT_KEYS } from "@/lib/domain/matching/weights";

export const metadata: Metadata = {
  title: "How it works",
  description: "From demand forecasting to verified handover: how REPLATE AI prevents and redistributes surplus food.",
};

const HARD_RULES = [
  "Recipient organization is verified and not suspended",
  "Listing is open and its collection deadline has not passed",
  "Food category is one the recipient accepts",
  "Mandatory dietary requirements are met and no excluded allergen is present",
  "Allergen information has been confirmed by the business",
  "Recipient has the storage the food needs (refrigeration, freezer or hot holding)",
  "Recipient has receiving capacity left today in the listing's unit (kg or portions)",
  "Recipient can collect within its pickup hours before the deadline",
  "Pickup is within the recipient's stated radius (when both locations are known)",
];

const LIFECYCLE = [
  ["Draft", "Saved privately by the business"],
  ["Available", "Published to eligible, verified recipients"],
  ["Reserved", "An offer or request is awaiting a response"],
  ["Accepted", "One recipient has committed; the quantity is locked"],
  ["Pickup scheduled", "A collection time before the deadline is agreed"],
  ["Handover pending", "One party has confirmed the handover"],
  ["Completed", "Both parties confirmed — impact is recorded once"],
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHero
        eyebrow="How it works"
        title="Prevent, redistribute, then measure."
        description="REPLATE AI combines demand forecasting with an explainable matching engine and a donation workflow that both organizations confirm."
      />
      <MarketingSection eyebrow="The workflow" title="Six steps from data to verified outcome">
        <StepsGrid />
      </MarketingSection>

      <MarketingSection
        eyebrow="Predict AI"
        title="Forecasts you can check, not just trust"
        className="border-y border-line bg-card"
        description="Predict AI uses only information that was known at least a week before each forecast date, and is judged on recent days it never saw during training."
      >
        <div className="grid gap-5 md:grid-cols-3">
          {[
            ["Leakage-free features", "Same-weekday averages and lags of 7–28 days. Nothing from the target day or the six days before it is used."],
            ["Honest model selection", "A transparent historical average, linear regression and a random forest are compared on a time-ordered holdout. A model is only selected if it beats the baseline."],
            ["Measured uncertainty", "Ranges come from the model's real errors on held-out days. With too little history, REPLATE AI says so instead of showing accuracy it can't measure."],
          ].map(([title, body]) => (
            <article key={title} className="rounded-2xl border border-line bg-canvas p-6">
              <h3 className="font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{body}</p>
            </article>
          ))}
        </div>
      </MarketingSection>

      <MarketingSection
        eyebrow="Match AI"
        title="Eligibility first, ranking second"
        description="A recipient who can't safely receive the food is never ranked as acceptable, however close or high-capacity it is."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-6 shadow-card">
            <h3 className="font-semibold text-ink">Hard eligibility rules</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              {HARD_RULES.map((r) => (
                <li key={r} className="flex gap-2.5 text-sm text-ink">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-danger" /> {r}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-card p-6 shadow-card">
            <h3 className="font-semibold text-ink">Explainable score</h3>
            <p className="mt-3 rounded-lg bg-forest px-4 py-3 font-mono text-sm text-lime">
              S = {WEIGHT_KEYS.map((k) => `${DEFAULT_MATCH_WEIGHTS[k].toFixed(2)}${WEIGHT_LABELS[k].symbol}`).join(" + ")}
            </p>
            <dl className="mt-4 flex flex-col gap-3">
              {WEIGHT_KEYS.map((k) => (
                <div key={k}>
                  <dt className="text-sm font-semibold text-ink">
                    {WEIGHT_LABELS[k].symbol} — {WEIGHT_LABELS[k].label}
                  </dt>
                  <dd className="text-sm leading-relaxed text-ink-muted">{WEIGHT_LABELS[k].description}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              Every component is normalized to 0–1. When a location is missing, distance is excluded and the remaining weights are re-normalized — distance is never guessed. Platform administrators maintain the weights centrally.
            </p>
          </div>
        </div>
      </MarketingSection>

      <MarketingSection
        eyebrow="Donation lifecycle"
        title="A clear, auditable path for every listing"
        className="border-y border-line bg-card"
        description="The database enforces every state change. Acceptance locks the listing so two recipients can never accept the same food, and partial acceptances relist the remainder."
      >
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {LIFECYCLE.map(([label, body], i) => (
            <li key={label} className="rounded-xl border border-line bg-canvas p-4">
              <span className="text-xs font-semibold text-emerald-700 tabular">{String(i + 1).padStart(2, "0")}</span>
              <p className="mt-1 text-sm font-semibold text-ink">{label}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-ink-muted">Listings can also be cancelled by the business or expire when the collection deadline passes.</p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
