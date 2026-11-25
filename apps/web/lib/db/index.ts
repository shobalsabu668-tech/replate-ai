import "server-only";
import postgres from "postgres";
import { getEnv } from "@/lib/env";
import { toDomainError } from "@/lib/errors";

/**
 * Database access.
 *
 * The server connects directly to PostgreSQL (Supabase's pooler in production,
 * the embedded server locally). Every user-facing query runs through
 * `withUser`, which opens a transaction, switches to Supabase's
 * `authenticated` role and sets the request JWT claims — exactly how the
 * Supabase Data API applies Row Level Security. RLS is therefore enforced by
 * the database for all user traffic, in addition to application checks.
 *
 * `withSystem` runs as the connection owner (bypassing RLS) and is reserved
 * for audited server tasks: auth bootstrap in local mode, rate limiting,
 * maintenance, and persisting ML results after authorisation.
 */
export type Sql = postgres.Sql<Record<string, never>>;
export type Tx = postgres.TransactionSql<Record<string, never>>;

declare global {
  var __replateSql: Sql | undefined;
}

function createClient(): Sql {
  const env = getEnv();
  return postgres(env.DATABASE_URL, {
    max: env.DATABASE_POOL_MAX,
    // Supabase's transaction pooler does not support prepared statements.
    prepare: false,
    ssl: env.databaseSsl ? "require" : false,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
    onnotice: () => {},
    transform: { ...postgres.camel, undefined: null },
    types: {
      // numeric → JS number (quantities stay far below float precision limits)
      numeric: { to: 1700, from: [1700], serialize: (v: unknown) => String(v), parse: (v: string) => Number(v) },
      // bigint (counts, identity ids) → JS number
      bigint: { to: 20, from: [20], serialize: (v: unknown) => String(v), parse: (v: string) => Number(v) },
      // date → 'YYYY-MM-DD' string (avoids local-time-zone shifts)
      date: { to: 1082, from: [1082], serialize: (v: unknown) => String(v), parse: (v: string) => v },
    },
    connection: { application_name: "replate-web" },
  }) as unknown as Sql;
}

export function getSql(): Sql {
  if (!globalThis.__replateSql) globalThis.__replateSql = createClient();
  return globalThis.__replateSql;
}

/** Run `fn` inside a transaction as the given user, with RLS enforced. */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("withUser requires a user id");
  const claims = JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated" });
  try {
    return (await getSql().begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`;
      return fn(tx as unknown as Tx);
    })) as T;
  } catch (error) {
    throw toDomainError(error);
  }
}

/** Run `fn` as the database owner (RLS bypassed). Only for audited server tasks. */
export async function withSystem<T>(fn: (tx: Tx) => Promise<T>, actingUserId?: string): Promise<T> {
  try {
    return (await getSql().begin(async (tx) => {
      if (actingUserId) {
        // Lets audit triggers attribute system writes to the user who caused them.
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: actingUserId })}, true)`;
      }
      return fn(tx as unknown as Tx);
    })) as T;
  } catch (error) {
    throw toDomainError(error);
  }
}

/** Lightweight connectivity check for /api/health. */
export async function pingDatabase(): Promise<{ ok: boolean; latencyMs: number }> {
  const started = Date.now();
  try {
    await getSql()`select 1`;
    return { ok: true, latencyMs: Date.now() - started };
  } catch {
    return { ok: false, latencyMs: Date.now() - started };
  }
}
