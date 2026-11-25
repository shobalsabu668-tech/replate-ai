"use client";

/** Last-resort error boundary (replaces the root layout when it fails). */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f7f8f3", color: "#18231d", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
          <h1 style={{ color: "#153d2b", fontSize: 24 }}>REPLATE AI is temporarily unavailable</h1>
          <p style={{ color: "#64736a", fontSize: 14, lineHeight: 1.6 }}>An unexpected error occurred. Please try again in a moment.</p>
          <button onClick={() => retry()} style={{ marginTop: 16, background: "#168451", color: "#fff", border: 0, borderRadius: 8, padding: "10px 16px", fontSize: 14, cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
