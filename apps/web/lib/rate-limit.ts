import "server-only";
import { headers } from "next/headers";
import { pickClientIp } from "@/lib/client-ip";
import { withSystem } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";

/**
 * Fixed-window rate limiting backed by PostgreSQL (private.rate_limit_hit), so
 * limits hold across serverless instances.
 *
 * If the database call itself errors, authentication limits fail CLOSED (a
 * limiter outage must not become a brute-force window) and everything else
 * fails open, to avoid locking users out of routine work during an outage.
 */
export const RATE_LIMITS = {
  // Sign-in is limited three ways: per IP + account, per account from any IP
  // (distributed guessing), and per IP across accounts (credential stuffing).
  login: { max: 10, windowSeconds: 15 * 60 },
  loginAccount: { max: 30, windowSeconds: 15 * 60 },
  loginIp: { max: 100, windowSeconds: 15 * 60 },
  signup: { max: 5, windowSeconds: 60 * 60 },
  passwordReset: { max: 5, windowSeconds: 60 * 60 },
  passwordResetAccount: { max: 5, windowSeconds: 60 * 60 },
  assistant: { max: 30, windowSeconds: 60 * 60 },
  upload: { max: 60, windowSeconds: 60 * 60 },
  forecast: { max: 20, windowSeconds: 60 * 60 },
  classify: { max: 30, windowSeconds: 60 * 60 },
  mutation: { max: 300, windowSeconds: 60 * 60 },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

const FAIL_CLOSED: ReadonlySet<RateLimitName> = new Set([
  "login",
  "loginAccount",
  "loginIp",
  "signup",
  "passwordReset",
  "passwordResetAccount",
]);

/** The client IP, trusting only the configured number of proxies (TRUSTED_PROXY_COUNT). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return pickClientIp(h.get("x-forwarded-for"), h.get("x-real-ip"), getEnv().TRUSTED_PROXY_COUNT);
}

export async function checkRateLimit(name: RateLimitName, subject: string): Promise<boolean> {
  const { max, windowSeconds } = RATE_LIMITS[name];
  try {
    return await withSystem(async (tx) => {
      const [row] = await tx<{ allowed: boolean }[]>`
        select private.rate_limit_hit(${`${name}:${subject}`}, ${max}, ${windowSeconds}) as allowed`;
      return row.allowed;
    });
  } catch (error) {
    const failClosed = FAIL_CLOSED.has(name);
    logger.error("rate limiter unavailable", { name, failClosed, error });
    return !failClosed;
  }
}

export async function enforceRateLimit(name: RateLimitName, subject: string): Promise<void> {
  if (!(await checkRateLimit(name, subject))) {
    throw new DomainError("rate_limited", "Too many requests. Please wait a few minutes and try again.", 429);
  }
}
