import "server-only";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

/**
 * Server-side environment configuration, validated on first use.
 * Nothing in this module is ever sent to the browser: no variable here is
 * prefixed NEXT_PUBLIC_, and the module is guarded by `server-only`.
 */
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.preprocess(emptyToUndefined, z.string().url().default("http://localhost:3000")),

  DATABASE_URL: z.string({ error: "DATABASE_URL is required" }).min(1, "DATABASE_URL is required"),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  DATABASE_SSL: z.enum(["auto", "require", "disable"]).default("auto"),

  AUTH_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["supabase", "local"]).optional()),
  SUPABASE_URL: optionalUrl,
  SUPABASE_PUBLISHABLE_KEY: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  LOCAL_AUTH_SECRET: z.preprocess(emptyToUndefined, z.string().min(32, "LOCAL_AUTH_SECRET must be at least 32 characters").optional()),
  LOCAL_AUTH_ALLOW_PRODUCTION: z.enum(["true", "false"]).default("false"),

  STORAGE_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["supabase", "local"]).optional()),
  // Outside the repository by default (dev servers watch the source tree).
  LOCAL_STORAGE_DIR: z.preprocess(emptyToUndefined, z.string().default(path.join(os.homedir(), ".replate-ai", "uploads"))),
  FILE_SIGNING_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),

  ML_API_URL: optionalUrl,
  ML_API_KEY: optionalString,
  ML_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_MODEL: z.string().default("claude-opus-5-5"),
  AI_EXTERNAL_PROVIDER_ENABLED: z.enum(["true", "false"]).default("true"),

  CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),

  // Proxies in front of the app that append to X-Forwarded-For (Vercel: 1).
  // 0 ignores the header. Used for per-IP rate limits.
  TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).max(5).default(1),
});

export type Env = z.infer<typeof schema> & {
  authProvider: "supabase" | "local";
  storageProvider: "supabase" | "local";
  fileSigningSecret: string;
  databaseSsl: boolean;
  isProduction: boolean;
};

let cached: Env | null = null;

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

function isLocalDatabase(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new ConfigurationError(`Invalid server configuration — ${issues}`);
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === "production";
  const authProvider = e.AUTH_PROVIDER ?? (e.SUPABASE_URL ? "supabase" : "local");
  const storageProvider = e.STORAGE_PROVIDER ?? (authProvider === "supabase" && e.SUPABASE_SECRET_KEY ? "supabase" : "local");

  if (authProvider === "supabase" && (!e.SUPABASE_URL || !e.SUPABASE_PUBLISHABLE_KEY)) {
    throw new ConfigurationError("AUTH_PROVIDER=supabase requires SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
  }
  if (authProvider === "local") {
    if (!e.LOCAL_AUTH_SECRET) {
      throw new ConfigurationError("Local authentication requires LOCAL_AUTH_SECRET (run `npm run setup`).");
    }
    if (isProduction && e.LOCAL_AUTH_ALLOW_PRODUCTION !== "true") {
      throw new ConfigurationError(
        "Local authentication is a development alternative. Configure Supabase Auth for production, or set LOCAL_AUTH_ALLOW_PRODUCTION=true deliberately.",
      );
    }
  }
  if (storageProvider === "supabase" && (!e.SUPABASE_URL || !e.SUPABASE_SECRET_KEY)) {
    throw new ConfigurationError("STORAGE_PROVIDER=supabase requires SUPABASE_URL and SUPABASE_SECRET_KEY.");
  }
  const fileSigningSecret = e.FILE_SIGNING_SECRET ?? e.LOCAL_AUTH_SECRET ?? e.SUPABASE_SECRET_KEY;
  if (storageProvider === "local" && !fileSigningSecret) {
    throw new ConfigurationError("Local file storage requires FILE_SIGNING_SECRET or LOCAL_AUTH_SECRET.");
  }

  cached = {
    ...e,
    authProvider,
    storageProvider,
    fileSigningSecret: fileSigningSecret ?? "",
    databaseSsl: e.DATABASE_SSL === "require" || (e.DATABASE_SSL === "auto" && !isLocalDatabase(e.DATABASE_URL)),
    isProduction,
  };
  return cached;
}

/** Which optional integrations are configured — safe to show in the UI. */
export function integrationStatus() {
  const env = getEnv();
  return {
    authProvider: env.authProvider,
    storageProvider: env.storageProvider,
    mlService: Boolean(env.ML_API_URL),
    llm: Boolean(env.ANTHROPIC_API_KEY) && env.AI_EXTERNAL_PROVIDER_ENABLED === "true",
  };
}
