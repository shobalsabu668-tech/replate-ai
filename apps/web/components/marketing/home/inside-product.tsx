import Image from "next/image";
import { cn } from "@/lib/utils";

const SHOTS = [
  {
    src: "/marketing/business_overview-1440.png",
    width: 1440,
    height: 900,
    alt: "Business overview in the REPLATE AI app: surplus listed today, food redistributed this month marked verified, outstanding donations, recorded waste, tomorrow's preparation plan per menu item and upcoming collection deadlines, all labelled as synthetic demo data.",
    title: "Business overview",
    caption: "Today's leftovers, confirmed donations, recorded waste and tomorrow's cooking plan.",
    className: "lg:col-span-8",
  },
  {
    src: "/marketing/recipient_matches-390.png",
    width: 390,
    height: 900,
    alt: "Available food for a recipient on a phone: a vegetable biryani listing ranked 96 by Match AI, with plain-language reasons and the five score components.",
    title: "Recipient matches, on a phone",
    caption: "Food offers ranked by fit, with the reasons and every part of the score.",
    className: "lg:col-span-4 lg:row-span-2",
  },
  {
    src: "/marketing/business_forecasts-1440.png",
    width: 1440,
    height: 900,
    alt: "Predict AI forecasting screen: a synthetic-data warning, model training with horizon and service level, the selected Random Forest model, and demand data upload by CSV.",
    title: "Predict AI",
    caption: "Training a forecast, choosing a safety level, and the demo-data warning the app shows.",
    className: "lg:col-span-4",
  },
  {
    src: "/marketing/donation-detail-1440.png",
    width: 1440,
    height: 900,
    alt: "Donation detail: a chicken curry donation with its timeline (accepted, pickup scheduled, handover confirmation, completed), the next step to confirm the handover, food and handling details and the recipient's contact.",
    title: "Donation detail",
    caption: "The donation's timeline, with both sides' confirmations and what each side does next.",
    className: "lg:col-span-4",
  },
];

export function InsideProduct() {
  return (
    <section aria-labelledby="inside-title" className="bg-paper-deep text-ink">
      <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32">
        <div className="reveal grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <p className="mk-eyebrow text-emerald-700">Inside the app</p>
            <h2 id="inside-title" className="font-display text-display-lg mt-5 text-balance text-forest">
              The real app, not a mock-up.
            </h2>
          </div>
          <p className="max-w-xl text-lg leading-relaxed text-paper-ink-muted lg:justify-self-end">
            These are screenshots of the working app, filled with made-up demo organizations. The app marks demo data on every page, and so
            do we.
          </p>
        </div>
        <div className="mt-14 grid gap-x-6 gap-y-10 lg:grid-cols-12">
          {SHOTS.map((shot) => (
            <figure key={shot.src} className={cn("reveal flex flex-col", shot.className)}>
              <div
                className={cn(
                  "overflow-hidden rounded-xl border border-forest/15 bg-card shadow-[0_24px_60px_-36px_rgb(21_61_43/0.45)]",
                  shot.width < 1000 && "mx-auto w-full max-w-[22rem] lg:max-w-none",
                )}
              >
                <Image
                  src={shot.src}
                  width={shot.width}
                  height={shot.height}
                  alt={shot.alt}
                  sizes={shot.width < 1000 ? "(min-width: 1024px) 30vw, 22rem" : "(min-width: 1024px) 60vw, 100vw"}
                  className="h-auto w-full"
                />
              </div>
              <figcaption className="mt-4">
                <span className="mk-eyebrow text-forest">{shot.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-paper-ink-muted">{shot.caption}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
