import { cn } from "@/lib/utils";

/**
 * The logo's rim as a drawing: a ring that is open while food can still escape
 * and closed once the loop is complete, with calibration ticks for "measure
 * everything". Decorative; always aria-hidden.
 */
const TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  const major = i % 6 === 0;
  const r1 = 43.5;
  const r2 = major ? 48 : 46;
  return {
    x1: 50 + Math.cos(a) * r1,
    y1: 50 + Math.sin(a) * r1,
    x2: 50 + Math.cos(a) * r2,
    y2: 50 + Math.sin(a) * r2,
    major,
  };
});

const CIRCUMFERENCE = 2 * Math.PI * 37;
const OPEN_ARC = (290 / 360) * CIRCUMFERENCE;

export function PlateRing({
  closed = false,
  ticks = true,
  leaf = false,
  className,
}: {
  closed?: boolean;
  ticks?: boolean;
  leaf?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={cn("overflow-visible", className)}>
      {ticks && (
        <g stroke="currentColor" strokeLinecap="round">
          {TICKS.map((t, i) => (
            <line
              key={i}
              x1={t.x1.toFixed(2)}
              y1={t.y1.toFixed(2)}
              x2={t.x2.toFixed(2)}
              y2={t.y2.toFixed(2)}
              strokeWidth={t.major ? 1.1 : 0.7}
              opacity={t.major ? 0.55 : 0.3}
            />
          ))}
        </g>
      )}
      <circle
        cx="50"
        cy="50"
        r="37"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={closed ? undefined : `${OPEN_ARC.toFixed(1)} ${(CIRCUMFERENCE - OPEN_ARC).toFixed(1)}`}
        transform="rotate(-50 50 50)"
      />
      {leaf && (
        <g transform="translate(50 50) scale(3.6) translate(-16 -16)">
          <path d="M12.2 19.6c0-4.7 3.4-7.8 8.1-8.2-.2 4.8-3.3 8.2-8.1 8.2Z" fill="currentColor" />
          <path d="M12.6 19.2 17 14.8" strokeWidth="0.9" strokeLinecap="round" stroke="var(--mk-stage-950)" />
        </g>
      )}
    </svg>
  );
}
