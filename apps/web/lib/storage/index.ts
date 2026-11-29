import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";

/**
 * Object storage for listing images.
 *  - supabase: private Supabase Storage bucket `listing-images`, served via signed URLs.
 *  - local:    files on disk under LOCAL_STORAGE_DIR, served by /api/files with
 *              HMAC-signed, expiring URLs (development alternative).
 * Paths are always "<organization uuid>/<object uuid>.<ext>" and validated.
 *
 * Signed URLs are cached per instance and reused while at least
 * MIN_REMAINING_SECONDS of validity remain, so a page re-render produces the
 * same URLs (browser and image caches keep working) and a list of N photos
 * costs one batched Storage call instead of N.
 */
export const BUCKET = "listing-images";
const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
const DEFAULT_TTL_SECONDS = 3600;
const MIN_REMAINING_SECONDS = 600;
const CACHE_LIMIT = 5000;

export function isValidStoragePath(p: string): boolean {
  return PATH_PATTERN.test(p);
}

export interface StorageProvider {
  readonly mode: "supabase" | "local";
  put(objectPath: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(objectPaths: string[]): Promise<void>;
  signedUrl(objectPath: string, expiresInSeconds?: number): Promise<string | null>;
  /** Signed URLs for many objects in one call (invalid paths map to null). */
  signedUrls(objectPaths: string[], expiresInSeconds?: number): Promise<Map<string, string | null>>;
}

// ---------------------------------------------------------------------------
// Signed-URL cache (shared by both providers)
// ---------------------------------------------------------------------------
declare global {
  var __replateSignedUrls: Map<string, { url: string; expiresAt: number }> | undefined;
}

function urlCache() {
  return (globalThis.__replateSignedUrls ??= new Map());
}

function cachedUrl(objectPath: string): string | null {
  const hit = urlCache().get(objectPath);
  if (!hit) return null;
  if (hit.expiresAt - Date.now() < MIN_REMAINING_SECONDS * 1000) {
    urlCache().delete(objectPath);
    return null;
  }
  return hit.url;
}

function rememberUrl(objectPath: string, url: string, expiresInSeconds: number) {
  const cache = urlCache();
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(objectPath, { url, expiresAt: Date.now() + expiresInSeconds * 1000 });
}

function forgetUrls(objectPaths: string[]) {
  for (const p of objectPaths) urlCache().delete(p);
}

async function signMany(
  objectPaths: string[],
  expiresInSeconds: number,
  signUncached: (paths: string[]) => Promise<Map<string, string | null>>,
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const missing: string[] = [];
  for (const p of new Set(objectPaths)) {
    if (!isValidStoragePath(p)) {
      out.set(p, null);
      continue;
    }
    const hit = cachedUrl(p);
    if (hit) out.set(p, hit);
    else missing.push(p);
  }
  if (missing.length > 0) {
    const signed = await signUncached(missing);
    for (const p of missing) {
      const url = signed.get(p) ?? null;
      out.set(p, url);
      if (url) rememberUrl(p, url, expiresInSeconds);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// URL signing (local provider)
// ---------------------------------------------------------------------------
function sign(objectPath: string, expires: number): string {
  return createHmac("sha256", getEnv().fileSigningSecret).update(`${objectPath}:${expires}`).digest("base64url");
}

export function verifySignedFile(objectPath: string, expires: string | null, signature: string | null): boolean {
  if (!isValidStoragePath(objectPath) || !expires || !signature) return false;
  const exp = Number(expires);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = Buffer.from(sign(objectPath, exp));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function localStorageRoot(): string {
  // Runtime-only directory outside the deployment bundle; excluded from output file tracing.
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), getEnv().LOCAL_STORAGE_DIR);
}

function localSignedUrl(objectPath: string, expiresInSeconds: number): string {
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return `/api/files/${objectPath}?exp=${expires}&sig=${sign(objectPath, expires)}`;
}

const localProvider: StorageProvider = {
  mode: "local",
  async put(objectPath, bytes) {
    if (!isValidStoragePath(objectPath)) throw new Error("Invalid storage path");
    const target = path.join(/*turbopackIgnore: true*/ localStorageRoot(), objectPath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes, { flag: "wx" });
  },
  async remove(objectPaths) {
    const valid = objectPaths.filter(isValidStoragePath);
    forgetUrls(valid);
    await Promise.all(valid.map((p) => fs.rm(path.join(/*turbopackIgnore: true*/ localStorageRoot(), p), { force: true })));
  },
  async signedUrl(objectPath, expiresInSeconds = DEFAULT_TTL_SECONDS) {
    return (await localProvider.signedUrls([objectPath], expiresInSeconds)).get(objectPath) ?? null;
  },
  async signedUrls(objectPaths, expiresInSeconds = DEFAULT_TTL_SECONDS) {
    return signMany(objectPaths, expiresInSeconds, async (paths) => new Map(paths.map((p) => [p, localSignedUrl(p, expiresInSeconds)])));
  },
};

// ---------------------------------------------------------------------------
// Supabase provider
// ---------------------------------------------------------------------------
declare global {
  var __replateSupabaseAdmin: SupabaseClient | undefined;
}

function supabaseAdmin(): SupabaseClient {
  if (!globalThis.__replateSupabaseAdmin) {
    const env = getEnv();
    globalThis.__replateSupabaseAdmin = createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return globalThis.__replateSupabaseAdmin;
}

const supabaseProvider: StorageProvider = {
  mode: "supabase",
  async put(objectPath, bytes, contentType) {
    if (!isValidStoragePath(objectPath)) throw new Error("Invalid storage path");
    const { error } = await supabaseAdmin().storage.from(BUCKET).upload(objectPath, bytes, { contentType, upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
  },
  async remove(objectPaths) {
    const valid = objectPaths.filter(isValidStoragePath);
    forgetUrls(valid);
    if (valid.length) await supabaseAdmin().storage.from(BUCKET).remove(valid);
  },
  async signedUrl(objectPath, expiresInSeconds = DEFAULT_TTL_SECONDS) {
    return (await supabaseProvider.signedUrls([objectPath], expiresInSeconds)).get(objectPath) ?? null;
  },
  async signedUrls(objectPaths, expiresInSeconds = DEFAULT_TTL_SECONDS) {
    return signMany(objectPaths, expiresInSeconds, async (paths) => {
      const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrls(paths, expiresInSeconds);
      const out = new Map<string, string | null>();
      if (error || !data) return out;
      for (const item of data) {
        if (item.path && !item.error && item.signedUrl) out.set(item.path, item.signedUrl);
      }
      return out;
    });
  },
};

export function getStorage(): StorageProvider {
  return getEnv().storageProvider === "supabase" ? supabaseProvider : localProvider;
}
