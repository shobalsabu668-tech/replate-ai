import { cn } from "@/lib/utils";

/**
 * Progressive, CSS-only reveal. Content is always rendered visible (no JS
 * required, crawler- and screen-reader-safe); browsers that support
 * scroll-driven animations fade it in as it enters the viewport, unless the
 * user prefers reduced motion. See `.reveal` in app/globals.css.
 */
export function FadeIn({ children, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return <div className={cn("reveal", className)}>{children}</div>;
}
