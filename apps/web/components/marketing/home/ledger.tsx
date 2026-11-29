import { METRIC_DEFINITIONS } from "@/lib/domain/impact";
import { cn } from "@/lib/utils";
import { MkButton } from "../mk-button";

const CHAIN = [
  { label: "Listed", basis: "recorded", note: "Posted as available. Not rescued yet." },
  { label: "Accepted", basis: "recorded", note: "A group said yes. Still not rescued." },
  { label: "Collected", basis: "recorded", note: "The group confirmed what it received." },
  { label: "Redistributed", basis: "verified", note: "The kitchen confirmed too. The smaller number counts, once." },
] as const;

const BASIS_LABEL = { recorded: "Recorded", verified: "Verified", estimated: "Estimated", observed: "Observed" } as const;

const RULES = [
  ["Counted once", "Each completed donation is counted once. The database makes sure of it."],
  ["The smaller number counts", "If the two sides report different amounts, the smaller one counts and the difference is kept on record."],
  ["Kilos and portions apart", "Grams become kilograms exactly. Portions are never turned into a weight."],
  ["No carbon claims", "No climate or carbon figures without a clear, checkable way to work them out."],
] as const;

function BasisTag({ basis }: { basis: keyof typeof BASIS_LABEL }) {
  return (
    <span
      className={cn(
        "mk-eyebrow inline-flex items-center rounded-full border px-2 py-0.5 text-[0.62rem]",
        basis === "verified" ? "border-emerald-700 bg-emerald-700 text-porcelain" : "border-forest/25 text-paper-ink-muted",
      )}
    >
      {BASIS_LABEL[basis]}
    </span>
  );
}

export function Ledger() {
  return (
    <section id="measure" aria-labelledby="measure-title" className="paper-texture relative text-ink">
      <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-14 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
          <div className="reveal">
            <p className="mk-eyebrow flex items-center gap-3 text-emerald-700">
              <span className="text-paper-ink-muted">04</span>
              <span aria-hidden className="h-px w-6 bg-current opacity-50" />
              Impact · Measure everything
            </p>
            <h2 id="measure-title" className="font-display text-display-lg mt-5 text-balance text-forest">
              Every number means exactly <em>one</em> thing.
            </h2>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-paper-ink-muted">
              Food that&apos;s posted isn&apos;t the same as food that&apos;s accepted, picked up or handed over. REPLATE AI keeps these
              apart, shows where every number comes from, and never mixes an estimate into a confirmed total. Every chart in the app also
              comes as a table.
            </p>
            <MkButton href="/impact" variant="line-dark" arrow className="mt-9">
              See how we count
            </MkButton>
          </div>

          <ol className="reveal relative flex flex-col" aria-label="How a donation is counted">
            <span aria-hidden className="absolute bottom-6 left-[0.9rem] top-6 w-px bg-forest/15" />
            {CHAIN.map((step, i) => {
              const verified = step.basis === "verified";
              return (
                <li key={step.label} className="relative grid grid-cols-[1.85rem_1fr] gap-5 pb-8 last:pb-0">
                  <span
                    aria-hidden
                    className={cn(
                      "relative z-10 mt-1 grid size-[1.85rem] place-items-center rounded-full border font-mono text-[0.7rem]",
                      verified ? "border-emerald-700 bg-emerald-700 text-porcelain" : "border-forest/25 bg-paper text-paper-ink-muted",
                    )}
                  >
                    {verified ? "✓✓" : i + 1}
                  </span>
                  <div className={cn("border-b border-forest/10 pb-6", i === CHAIN.length - 1 && "border-b-0 pb-0")}>
                    <div className="flex flex-wrap items-center gap-3">
                      <p className={cn("font-display text-3xl", verified ? "text-emerald-700" : "text-forest")}>{step.label}</p>
                      <BasisTag basis={step.basis} />
                    </div>
                    <p className="mt-1.5 text-paper-ink-muted">{step.note}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div aria-hidden className="mk-rule mt-20 text-forest" />

        <div className="reveal mt-12">
          <h3 className="mk-eyebrow text-paper-ink-muted">What each number means, everywhere in the app</h3>
          <dl className="mt-6 grid border-t border-forest/15">
            {Object.values(METRIC_DEFINITIONS).map((m, i) => (
              <div key={m.label} className="grid gap-2 border-b border-forest/10 py-4 md:grid-cols-[3rem_15rem_1fr_7rem] md:items-baseline md:gap-6">
                <span aria-hidden className="hidden font-mono text-xs text-paper-ink-muted md:block">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <dt className="font-medium text-forest">{m.label}</dt>
                <dd className="text-sm leading-relaxed text-paper-ink-muted">{m.definition}</dd>
                <dd className="md:text-right">
                  <BasisTag basis={m.basis} />
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <ul className="reveal mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {RULES.map(([title, body]) => (
            <li key={title} className="border-t-2 border-forest pt-4">
              <p className="font-display text-xl text-forest">{title}</p>
              <p className="mt-2 text-sm leading-relaxed text-paper-ink-muted">{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
