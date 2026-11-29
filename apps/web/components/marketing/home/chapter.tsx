import { cn } from "@/lib/utils";

/**
 * A cinematic chapter: a transparent section over the fixed stage. Its
 * position in the document drives the 3D story (see stage/scroll-timeline.tsx).
 */
export function StageChapter({
  index,
  id,
  range,
  label,
  className,
  children,
}: {
  index: number;
  id?: string;
  range?: "enter";
  /** Accessible name for the section (its visible heading usually provides it). */
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-label={label}
      data-stage-chapter={index}
      data-stage-range={range}
      className={cn("relative scroll-mt-0 text-porcelain", className)}
    >
      {children}
    </section>
  );
}

/**
 * One reading step. Wide screens: a left column, vertically centred, with the
 * scene to the right (a scrim keeps it legible). Tall screens (phones) can't
 * hold both, so the text becomes a solid reading sheet that scrolls over a
 * full-screen scene, and each step leaves room for the scene to play alone
 * (the Pudding's mobile scrollytelling pattern).
 */
export function Beat({ children, className, tall = false }: { children: React.ReactNode; className?: string; tall?: boolean }) {
  return (
    <div
      className={cn(
        "mx-auto flex max-w-7xl items-end px-3 pb-[6svh] sm:px-8 lg:items-center lg:pb-0",
        "[@media(max-aspect-ratio:9/10)]:pt-[75svh] [@media(min-aspect-ratio:9/10)]:min-h-[100svh]",
        tall && "[@media(min-aspect-ratio:9/10)]:min-h-[130svh]",
        className,
      )}
    >
      <div
        className={cn(
          // Narrower on 1024–1279 px screens so the scene keeps half the width.
          "reveal w-full max-w-[34rem] lg:max-w-[28rem] xl:max-w-[34rem]",
          "[@media(max-aspect-ratio:9/10)]:rounded-[1.25rem] [@media(max-aspect-ratio:9/10)]:border [@media(max-aspect-ratio:9/10)]:border-porcelain/10",
          "[@media(max-aspect-ratio:9/10)]:bg-stage-950/[0.97] [@media(max-aspect-ratio:9/10)]:p-5 [@media(max-aspect-ratio:9/10)]:shadow-[0_-20px_60px_-30px_rgb(0_0_0/0.9)]",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function ChapterMark({ n, children, tone = "lime" }: { n?: string; children: React.ReactNode; tone?: "lime" | "saffron" }) {
  return (
    <p className={cn("mk-eyebrow flex items-center gap-3", tone === "lime" ? "text-lime" : "text-saffron")}>
      {n && <span className="text-porcelain/45">{n}</span>}
      {n && <span aria-hidden className="h-px w-6 bg-current opacity-50" />}
      <span>{children}</span>
    </p>
  );
}

export const stageH2 = "font-display text-display-lg mt-5 text-porcelain text-balance";
export const stageH3 = "font-display text-display-md text-porcelain text-balance";
export const stageBody = "mt-6 text-[1.05rem] leading-relaxed text-porcelain/75 sm:text-lg";
