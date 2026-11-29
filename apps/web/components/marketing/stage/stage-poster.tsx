/**
 * Static stand-in for the 3D stage: the empty plate with the logo's open ring,
 * in the hero's three-quarter view. Server-rendered, so it appears with the
 * first paint, stays as the fallback without WebGL, and the 3D scene pours
 * the food onto the same plate when it's ready.
 */
const CX = 200;
const CY = 120;
const RX = 180;
const RY = 96;

const TICKS = Array.from({ length: 96 }, (_, i) => {
  const a = (i / 96) * Math.PI * 2;
  const major = i % 8 === 0;
  const r0 = 0.875;
  const r1 = major ? 0.935 : 0.905;
  return {
    d: `M${(CX + Math.cos(a) * RX * r0).toFixed(1)} ${(CY + Math.sin(a) * RY * r0).toFixed(1)}L${(CX + Math.cos(a) * RX * r1).toFixed(1)} ${(CY + Math.sin(a) * RY * r1).toFixed(1)}`,
    major,
  };
});

export function StagePoster() {
  return (
    <div className="absolute left-[68%] top-[55%] w-[min(49vw,48rem)] -translate-x-1/2 -translate-y-1/2 [@media(max-aspect-ratio:9/10)]:left-1/2 [@media(max-aspect-ratio:9/10)]:top-[25%] [@media(max-aspect-ratio:9/10)]:w-[80vw]">
      <svg viewBox="0 0 400 250" className="h-auto w-full" focusable="false">
        <defs>
          <radialGradient id="poster-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#e3a23b" stopOpacity="0.22" />
            <stop offset="1" stopColor="#e3a23b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="poster-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#000" stopOpacity="0.7" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="poster-porcelain" cx="42%" cy="34%" r="75%">
            <stop offset="0" stopColor="#fbf7ee" />
            <stop offset="0.55" stopColor="#e9e2d3" />
            <stop offset="1" stopColor="#b9b1a1" />
          </radialGradient>
          <radialGradient id="poster-well" cx="46%" cy="40%" r="70%">
            <stop offset="0" stopColor="#f6f1e6" />
            <stop offset="0.8" stopColor="#ddd5c5" />
            <stop offset="1" stopColor="#c9c0ae" />
          </radialGradient>
        </defs>
        <ellipse cx={CX} cy={CY} rx="200" ry="125" fill="url(#poster-glow)" />
        <ellipse cx={CX + 12} cy={CY + 26} rx="182" ry="78" fill="url(#poster-shadow)" />
        <ellipse cx={CX} cy={CY + 7} rx={RX} ry={RY} fill="#9d9584" />
        <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="url(#poster-porcelain)" />
        <ellipse cx={CX} cy={CY + 4} rx={RX * 0.7} ry={RY * 0.68} fill="url(#poster-well)" />
        <g stroke="#2c5c44" strokeLinecap="round">
          {TICKS.map((t, i) => (
            <path key={i} d={t.d} strokeWidth={t.major ? 1.4 : 0.8} opacity={t.major ? 0.7 : 0.45} />
          ))}
        </g>
        <ellipse
          cx={CX}
          cy={CY}
          rx={RX * 0.837}
          ry={RY * 0.837}
          fill="none"
          stroke="#c7e89b"
          strokeWidth="3.2"
          strokeLinecap="round"
          pathLength={360}
          strokeDasharray="290 70"
          strokeDashoffset={-65}
        />
        <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="none" stroke="#fffaf0" strokeOpacity="0.55" strokeWidth="1.2" />
      </svg>
    </div>
  );
}
