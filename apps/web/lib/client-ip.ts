/**
 * Pick the client IP from proxy headers without trusting client-supplied hops.
 *
 * Each trusted proxy in front of the app appends the address it received the
 * request from to `X-Forwarded-For`, so the real client is the entry
 * `trustedProxies` positions from the right. Anything further left was sent
 * by the client and may be forged. Vercel replaces the header with a single
 * entry, which the default of 1 also handles.
 *
 * With `trustedProxies = 0` the header is ignored entirely.
 */
export function pickClientIp(forwardedFor: string | null, realIp: string | null, trustedProxies: number): string {
  if (trustedProxies > 0 && forwardedFor) {
    const hops = forwardedFor
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    if (hops.length > 0) return hops[Math.max(0, hops.length - trustedProxies)];
  }
  return realIp?.trim() || "unknown";
}
