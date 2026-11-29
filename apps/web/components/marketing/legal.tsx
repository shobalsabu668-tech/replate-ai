import { PageHero } from "./sections";

export function LegalPage({ title, updated, intro, sections }: { title: string; updated: string; intro: string; sections: [string, string[]][] }) {
  return (
    <>
      <PageHero eyebrow="Legal" title={title} description={`Last updated ${updated}`} />
      <article className="mx-auto max-w-3xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="rounded-lg border border-warning/25 bg-warning-50 p-4 text-sm leading-relaxed text-ink">
          This document describes how the REPLATE AI hackathon prototype handles information. It is not legal advice and has not been reviewed by a lawyer.
          Contact details shown are placeholders.
        </div>
        <p className="mt-8 leading-relaxed text-ink">{intro}</p>
        {sections.map(([heading, paragraphs]) => (
          <section key={heading} className="mt-10">
            <h2 className="font-display text-2xl text-forest">{heading}</h2>
            {paragraphs.map((p) => (
              <p key={p.slice(0, 40)} className="mt-3 leading-relaxed text-paper-ink-muted">
                {p}
              </p>
            ))}
          </section>
        ))}
      </article>
    </>
  );
}
