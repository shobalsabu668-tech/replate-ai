import postgres from "postgres";

/**
 * E2E runs register new accounts, which the (deliberately strict) sign-up rate
 * limit would block after a few runs. Clear the counters — on a LOCAL database
 * only; this never runs against a remote host.
 */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL ?? "";
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  })();
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    console.warn("[e2e] DATABASE_URL is not local — leaving rate-limit counters untouched.");
    return;
  }
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`delete from private.rate_limits`;
  } finally {
    await sql.end();
  }
}
