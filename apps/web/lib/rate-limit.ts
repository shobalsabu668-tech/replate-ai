import "server-only";
import { headers } from "next/headers";
import { withSystem } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";

/**
 * Fixed-window rate limiting backed by PostgreSQL (private.rate_limit_hit), so
 * limits hold across serverless instances. Fails open if the database call
 * itself errors, to avoid locking users out during an outage (logged).
 */
export const RATE_LIMITS = {
  login: { max: 10, windowSeconds: 15 * 60 },
  signup: { max: 5, windowSeconds: 60 * 60 },
  passwordReset: { max: 5, windowSeconds: 60 * 60 },
  assistant: { max: 30, windowSeconds: 60 * 60 },
  upload: { max: 60, windowSeconds: 60 * 60 },
  forecast: { max: 20, windowSeconds: 60 * 60 },
  classify: { max: 30, windowSeconds: 60 * 60 },
  mutation: { max: 300, windowSeconds: 60 * 60 },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "unknown";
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
    logger.error("rate limiter unavailable", { name, error });
    return true;
  }
}

export async function enforceRateLimit(name: RateLimitName, subject: string): Promise<void> {
  if (!(await checkRateLimit(name, subject))) {
    throw new DomainError("rate_limited", "Too many requests. Please wait a few minutes and try again.", 429);
  }
}
