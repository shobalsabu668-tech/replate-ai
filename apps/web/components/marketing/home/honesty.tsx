import Link from "next/link";

/** Only claims that can be checked in the repository (README, TESTING.md, SECURITY.md). */
const BUILT = [
  ["167 tests passing", "99 unit, 37 database, 22 forecasting and 9 end-to-end (whole-journey) tests, passing on a local machine as of 25 Nov 2026."],
  ["Data kept separate", "The database stops each organization from seeing another's data, on every table. Tests try to break this by reading other organizations' data, swapping IDs and giving themselves extra powers."],
  ["Only one can win", "A test has two groups accept the same food at the same moment. Only one succeeds."],
  ["Keys stay on the server", "The forecasting service and Claude are only called from our server, so no secret key reaches your browser."],
];

const NOT_CLAIMED = [
  "No pilots, partners or real-world results.",
  "No carbon or climate figures.",
  "No food-safety certificate. The kitchen giving the food stays responsible for it.",
  "No real data in the demo. It is made up, and labelled wherever it appears.",
];

export function Honesty() {
  return (
    <section aria-labelledby="honesty-title" className="bg-paper-deep text-ink">
      <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
        <div className="reveal max-w-3xl">
          <p className="mk-eyebrow text-emerald-700">Trust is the product</p>
          <h2 id="honesty-title" className="font-display text-display-lg mt-5 text-balance text-forest">
            What we can show, and what we don&apos;t claim.
          </h2>
        </div>
        <div className="mt-14 grid gap-12 lg:grid-cols-[1.35fr_1fr] lg:gap-20">
          <dl className="reveal grid gap-x-10 sm:grid-cols-2">
            {BUILT.map(([figure, text]) => (
              <div key={figure} className="border-t border-forest/15 py-6">
                <dt className="font-display text-2xl text-forest">{figure}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-paper-ink-muted">{text}</dd>
              </div>
            ))}
          </dl>
          <div className="reveal">
            <h3 className="mk-eyebrow text-paper-ink-muted">Not claimed</h3>
            <ul className="mt-4 flex flex-col">
              {NOT_CLAIMED.map((line) => (
                <li key={line} className="flex gap-3 border-t border-forest/15 py-4 text-forest">
                  <span aria-hidden className="font-mono text-forest/55">
                    ✕
                  </span>
                  {line}
                </li>
              ))}
            </ul>
            <Link
              href="/about"
              className="mk-link mt-6 inline-block text-sm font-medium text-emerald-700 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald"
            >
              Read why REPLATE AI exists →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
