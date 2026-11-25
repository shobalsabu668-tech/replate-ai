import { ImageResponse } from "next/og";

export const alt = "REPLATE AI — Waste less. Rescue more. Measure everything.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#153d2b", padding: 72, color: "#ffffff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "#0e2a1d", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 34, height: 34, borderRadius: 999, border: "5px solid #c7e89b" }} />
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, display: "flex" }}>
            REPLATE<span style={{ color: "#c7e89b", marginLeft: 10 }}>AI</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 74, fontWeight: 700, lineHeight: 1.05, maxWidth: 950 }}>Food deserves a future beyond the plate.</div>
          <div style={{ fontSize: 30, color: "#c7e89b" }}>Waste less. Rescue more. Measure everything.</div>
        </div>
        <div style={{ fontSize: 22, color: "rgba(255,255,255,0.7)" }}>Demand forecasting · Explainable recipient matching · Verified impact</div>
      </div>
    ),
    size,
  );
}
