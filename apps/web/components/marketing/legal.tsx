export function LegalPage({ title, updated, intro, sections }: { title: string; updated: string; intro: string; sections: [string, string[]][] }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
      <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">Legal</p>
      <h1 className="mt-2 text-4xl font-semibold text-forest">{title}</h1>
      <p className="mt-2 text-sm text-ink-muted">Last updated {updated}</p>
      <div className="mt-6 rounded-lg border border-warning/25 bg-warning-50 p-4 text-sm leading-relaxed text-ink">
        This document describes how the REPLATE AI hackathon prototype handles information. It is not legal advice and has not been reviewed by a lawyer.
        Contact details shown are placeholders.
      </div>
      <p className="mt-8 leading-relaxed text-ink">{intro}</p>
      {sections.map(([heading, paragraphs]) => (
        <section key={heading} className="mt-8">
          <h2 className="text-xl font-semibold text-forest">{heading}</h2>
          {paragraphs.map((p) => (
            <p key={p.slice(0, 40)} className="mt-3 leading-relaxed text-ink-muted">
              {p}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}
