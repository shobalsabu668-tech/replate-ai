import { Beat, ChapterMark, StageChapter, stageBody, stageH2, stageH3 } from "./chapter";

const POINTS = [
  ["No peeking", "Each forecast only uses numbers from at least a week earlier, so it can't peek at the answer."],
  [
    "Must beat a simple guess",
    "A simple average and two machine-learning models are tested on recent days they never saw. Machine learning is only used if it beats the simple average.",
  ],
  [
    "Honest when unsure",
    "Each forecast comes with a likely range, based on its real mistakes on those test days. Without enough history, Predict AI says how much more it needs instead of showing an accuracy it can't measure.",
  ],
] as const;

const LEGEND = [
  ["bg-porcelain", "Needed: what people will eat"],
  ["bg-saffron", "Spare: a small safety margin"],
  ["bg-ghost", "Not needed: extra cooked out of habit"],
] as const;

export function Predict() {
  return (
    <StageChapter index={2} id="predict" label="Predict AI">
      <Beat>
        <ChapterMark n="01">Predict AI · Cook the right amount</ChapterMark>
        <h2 className={stageH2}>
          The easiest food to save is the food you <em className="text-lime">never cooked.</em>
        </h2>
        <p className={stageBody}>
          Predict AI learns from your kitchen&apos;s own past numbers: how much of each dish people wanted. Upload a spreadsheet or type
          them in, and it suggests how much to make for each of the next seven days.
        </p>
      </Beat>
      <Beat>
        <h3 className={stageH3}>Forecasts that have to prove themselves.</h3>
        <ul aria-label="In the 3D scene: one column of grains for each day" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-porcelain/70">
          {LEGEND.map(([swatch, label]) => (
            <li key={label} className="flex items-center gap-2">
              <span aria-hidden className={`h-2.5 w-4 rounded-full ${swatch}`} />
              {label}
            </li>
          ))}
        </ul>
        <dl className="mt-7 flex flex-col gap-5">
          {POINTS.map(([term, text]) => (
            <div key={term} className="border-l border-lime/40 pl-4">
              <dt className="mk-eyebrow text-lime/90">{term}</dt>
              <dd className="mt-1.5 leading-relaxed text-porcelain/75">{text}</dd>
            </div>
          ))}
        </dl>
      </Beat>
      <Beat>
        <h3 className={stageH3}>Make what&apos;s needed, plus a small safety margin.</h3>
        <p className={stageBody}>
          The suggestion is the forecast plus a safety margin, and you choose how careful to be about running out. The gap between that
          and what you usually make is shown as food you could avoid cooking. It is always marked as an <em>estimate</em> and never added
          to confirmed results.
        </p>
        <figure className="mt-8 border-t border-porcelain/15 pt-5">
          <p className="mk-eyebrow text-porcelain/50">Made-up demo data</p>
          <p className="mt-2 font-display text-2xl text-porcelain">
            Off by <span className="text-lime">10.7%</span> <span className="text-porcelain/40">vs</span> 12.1%
          </p>
          <figcaption className="mt-2 text-sm leading-relaxed text-porcelain/60">
            We replayed ten weeks: each week the model learned only from the past, then forecast the next 7 days. It was off by 10.7% on
            average, and the simple average by 12.1%, over 350 dish-days it had never seen. Cooking its suggestion would have meant about a
            third less surplus for dishes counted in portions. All from made-up history: this shows the method works. It is not a real-world
            claim.
          </figcaption>
        </figure>
        <p className="mt-6 text-sm text-porcelain/50">
          In the 3D scene: one example dish over 14 days. At weekends fewer people eat, but habit cooks the same, so that&apos;s where the
          &ldquo;not needed&rdquo; layer is thickest.
        </p>
      </Beat>
    </StageChapter>
  );
}
