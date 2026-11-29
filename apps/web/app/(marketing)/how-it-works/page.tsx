import type { Metadata } from "next";
import { SCORE_PARTS } from "@/components/marketing/score-parts";
import { CtaBand, MarketingSection, PageHero, StepsGrid } from "@/components/marketing/sections";
import { DEFAULT_MATCH_WEIGHTS, WEIGHT_KEYS } from "@/lib/domain/matching/weights";

export const metadata: Metadata = {
  title: "How it works",
  description: "From demand forecasting to verified handover: how REPLATE AI prevents and redistributes surplus food.",
};

const HARD_RULES = [
  "The group has been approved and isn't suspended",
  "The food is still on offer and its pickup deadline hasn't passed",
  "The group accepts this kind of food",
  "It meets the group's diet needs and contains none of the allergens it avoids",
  "The kitchen has confirmed the allergen information",
  "The group can store it properly: in a fridge, a freezer or kept hot",
  "The group still has room today, in the same unit as the post (kilos or portions)",
  "The group can collect during its pickup hours, before the deadline",
  "The pickup is within the distance the group will travel (when both locations are known)",
];

const LIFECYCLE = [
  ["Draft", "Saved privately by the kitchen"],
  ["Available", "Shown to approved groups that can take it"],
  ["Reserved", "An offer or request is waiting for an answer"],
  ["Accepted", "One group said yes; the amount is locked"],
  ["Pickup scheduled", "A pickup time before the deadline is agreed"],
  ["Handover pending", "One side has confirmed the handover"],
  ["Completed", "Both sides confirmed, so it is counted once"],
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHero
        eyebrow="How it works"
        title="Cook less, share the rest, count what's real."
        description="REPLATE AI predicts how much food you'll need, finds the right group for what's left, and counts each handover once both sides confirm it."
      />
      <MarketingSection eyebrow="The steps" title="Six steps, from your numbers to a confirmed result">
        <StepsGrid />
      </MarketingSection>

      <MarketingSection
        eyebrow="Predict AI"
        title="Forecasts you can check, not just trust"
        className="border-y border-line bg-card"
        description="Predict AI only uses information from at least a week before the day it predicts, and it is tested on recent days it never saw while learning."
      >
        <div className="grid gap-5 md:grid-cols-3">
          {[
            ["No peeking at the answer", "It uses things like the average for the same weekday, from 7 to 28 days back. Nothing from the day being predicted, or the six days before it, is used."],
            ["It has to beat a simple guess", "A simple average and two machine-learning models are tested on the most recent days, which they never saw. A model is only chosen if it beats the simple average."],
            ["Honest about doubt", "Each forecast's range comes from the model's real mistakes on test days. Without enough history, REPLATE AI says so instead of showing an accuracy it can't measure."],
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
        title="First, who can take it. Then, who fits best."
        description="A group that can't safely take the food is never shown as a match, however close it is or however much room it has."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-6 shadow-card">
            <h3 className="font-semibold text-ink">Must-have rules</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              {HARD_RULES.map((r) => (
                <li key={r} className="flex gap-2.5 text-sm text-ink">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-danger" /> {r}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-card p-6 shadow-card">
            <h3 className="font-semibold text-ink">A score you can understand</h3>
            <p className="mt-3 rounded-lg bg-forest px-4 py-3 font-mono text-sm text-lime">
              Score = {WEIGHT_KEYS.map((k) => `${Math.round(DEFAULT_MATCH_WEIGHTS[k] * 100)}% ${SCORE_PARTS[k].name.toLowerCase()}`).join(" + ")}
            </p>
            <dl className="mt-4 flex flex-col gap-3">
              {WEIGHT_KEYS.map((k) => (
                <div key={k}>
                  <dt className="text-sm font-semibold text-ink">
                    {SCORE_PARTS[k].name} ({Math.round(DEFAULT_MATCH_WEIGHTS[k] * 100)}%)
                  </dt>
                  <dd className="text-sm leading-relaxed text-ink-muted">{SCORE_PARTS[k].explain}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              Each part is scored from 0 to 1. If a location is missing, distance is left out and the other parts count for more, so distance is never guessed. Platform admins set how much each part counts.
            </p>
          </div>
        </div>
      </MarketingSection>

      <MarketingSection
        eyebrow="Donation lifecycle"
        title="A clear path for every food post"
        className="border-y border-line bg-card"
        description="The database checks every step. Once food is accepted it is locked, so two groups can never accept the same food. If only part is taken, the rest is posted again."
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
        <p className="mt-4 text-sm text-ink-muted">A kitchen can also cancel a post, and posts expire when the pickup deadline passes.</p>
      </MarketingSection>
      <div className="pt-16">
        <CtaBand />
      </div>
    </>
  );
}
