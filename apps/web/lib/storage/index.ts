import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";

/**
 * Object storage for listing images.
 *  - supabase: private Supabase Storage bucket `listing-images`, served via signed URLs.
 *  - local:    files on disk under LOCAL_STORAGE_DIR, served by /api/files with
 *              HMAC-signed, expiring URLs (development alternative).
 * Paths are always "<organization uuid>/<object uuid>.<ext>" and validated.
 */
export const BUCKET = "listing-images";
const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export function isValidStoragePath(p: string): boolean {
  return PATH_PATTERN.test(p);
}

export interface StorageProvider {
  readonly mode: "supabase" | "local";
  put(objectPath: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(objectPaths: string[]): Promise<void>;
  signedUrl(objectPath: string, expiresInSeconds?: number): Promise<string | null>;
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

const localProvider: StorageProvider = {
  mode: "local",
  async put(objectPath, bytes) {
    if (!isValidStoragePath(objectPath)) throw new Error("Invalid storage path");
    const target = path.join(/*turbopackIgnore: true*/ localStorageRoot(), objectPath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes, { flag: "wx" });
  },
  async remove(objectPaths) {
    await Promise.all(
      objectPaths.filter(isValidStoragePath).map((p) => fs.rm(path.join(/*turbopackIgnore: true*/ localStorageRoot(), p), { force: true })),
    );
  },
  async signedUrl(objectPath, expiresInSeconds = 3600) {
    if (!isValidStoragePath(objectPath)) return null;
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    return `/api/files/${objectPath}?exp=${expires}&sig=${sign(objectPath, expires)}`;
  },
};

function supabaseAdmin() {
  const env = getEnv();
  return createClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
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
    if (valid.length) await supabaseAdmin().storage.from(BUCKET).remove(valid);
  },
  async signedUrl(objectPath, expiresInSeconds = 3600) {
    if (!isValidStoragePath(objectPath)) return null;
    const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(objectPath, expiresInSeconds);
    return error ? null : data.signedUrl;
  },
};

export function getStorage(): StorageProvider {
  return getEnv().storageProvider === "supabase" ? supabaseProvider : localProvider;
}
