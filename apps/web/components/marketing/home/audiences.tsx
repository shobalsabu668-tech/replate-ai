import { MkButton } from "../mk-button";
import { PlateRing } from "../plate-ring";

const KITCHENS = ["Canteens", "Campus dining halls", "Hostels", "Hotels", "Bakeries", "Caterers", "Restaurants"];
const RECIPIENTS = ["Community kitchens", "Shelters", "Food banks", "NGOs", "Food recovery organizations"];

export function Audiences() {
  return (
    <section aria-labelledby="audiences-title" className="paper-texture text-ink">
      <div className="mx-auto max-w-7xl px-5 pb-24 sm:px-8 sm:pb-32">
        <h2 id="audiences-title" className="reveal font-display text-display-lg max-w-3xl text-balance text-forest">
          Built for both sides: those who give food, and those who receive it.
        </h2>
        <div className="mt-14 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          {/* Kitchens: the side that cooks. Dark, like the stage it starts on. */}
          <article className="reveal relative overflow-hidden rounded-[1.5rem] bg-forest p-8 text-porcelain sm:p-10">
            <PlateRing className="pointer-events-none absolute -right-16 -top-16 size-64 text-lime/25" />
            <p className="mk-eyebrow text-lime">For food businesses</p>
            <h3 className="font-display text-display-md mt-4 max-w-md">If you cook for many, make less and give away the rest.</h3>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Business types">
              {KITCHENS.map((k) => (
                <li key={k} className="rounded-full border border-porcelain/20 px-3 py-1 text-xs text-porcelain/80">
                  {k}
                </li>
              ))}
            </ul>
            <ul className="mt-8 grid gap-3 text-porcelain/85 sm:grid-cols-2">
              {[
                "See how much of each dish to make",
                "Post leftovers fast, with suggested details you can edit",
                "See which groups fit best, and why",
                "Track your waste and confirmed results",
              ].map((p) => (
                <li key={p} className="flex gap-2.5 text-sm leading-relaxed">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-lime" />
                  {p}
                </li>
              ))}
            </ul>
            <MkButton href="/for-businesses" arrow className="mt-10">
              For food businesses
            </MkButton>
          </article>

          {/* Recipients: the side that receives. Paper, ruled like a delivery note. */}
          <article className="reveal flex flex-col rounded-[1.5rem] border border-forest/20 p-8 sm:p-10">
            <p className="mk-eyebrow text-emerald-700">For recipient organizations</p>
            <h3 className="font-display text-display-md mt-4 max-w-md text-forest">If you feed people, see only food you can use.</h3>
            <p className="mt-5 text-sm leading-relaxed text-paper-ink-muted">{RECIPIENTS.join(" · ")}</p>
            <ol className="mt-8 flex flex-col border-t border-forest/15">
              {[
                ["Set up once", "How much you can take, diet needs, allergens to avoid, your fridges and freezers, and when and how far you can collect."],
                ["Get offers", "Food that already fits you, and you can ask for any other food you're able to take."],
                ["Collect", "Book the pickup and confirm what you received."],
                ["Report", "Keep a clear, checkable record of every completed donation."],
              ].map(([step, text], i) => (
                <li key={step} className="grid grid-cols-[2.5rem_6rem_1fr] gap-3 border-b border-forest/10 py-3.5 text-sm">
                  <span className="font-mono text-xs text-paper-ink-muted">{String(i + 1).padStart(2, "0")}</span>
                  <span className="font-medium text-forest">{step}</span>
                  <span className="leading-relaxed text-paper-ink-muted">{text}</span>
                </li>
              ))}
            </ol>
            <MkButton href="/for-recipients" variant="forest" arrow className="mt-10 self-start">
              For recipient organizations
            </MkButton>
          </article>
        </div>
      </div>
    </section>
  );
}
