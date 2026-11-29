const MODULES = [
  {
    name: "Waste logs",
    body: "Write down what gets thrown away each day, why, and where it went: animal feed, compost, digestion or landfill. See how much you kept out of the bin. Every edit is tracked.",
  },
  {
    name: "AI Analyst",
    body: "Ask “Which weekdays have the most leftovers?” and get an answer from your organization's own data, with sources. It can only read data, through a fixed list of approved lookups, and never writes its own database queries. It uses Claude when that's set up, and built-in rules otherwise.",
  },
  {
    name: "Administration",
    body: "Approve new organizations, keep an eye on food posts and donations, handle reported problems, see a full history of changes, and adjust how matches are scored.",
  },
  {
    name: "Notifications",
    body: "Alerts inside the app when food is offered, requested, accepted, picked up, confirmed, expired or cancelled, and when an organization is approved or not.",
  },
];

export function PlatformExtras() {
  return (
    <section aria-labelledby="extras-title" className="paper-texture text-ink">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
        <h2 id="extras-title" className="mk-eyebrow text-paper-ink-muted">
          Also in the app
        </h2>
        <ul className="mt-8 grid gap-x-10 gap-y-10 border-t border-forest/15 pt-10 md:grid-cols-2 lg:grid-cols-4">
          {MODULES.map((m) => (
            <li key={m.name} className="reveal">
              <p className="font-display text-2xl text-forest">{m.name}</p>
              <p className="mt-3 text-sm leading-relaxed text-paper-ink-muted">{m.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
