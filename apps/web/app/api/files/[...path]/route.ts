import fs from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/lib/env";
import { localStorageRoot, verifySignedFile } from "@/lib/storage";

/**
 * Serves locally stored listing images (local storage provider only).
 * Access requires an HMAC-signed, expiring URL produced after the server has
 * authorised the viewer against food_images RLS.
 */
const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export async function GET(request: Request, ctx: RouteContext<"/api/files/[...path]">) {
  if (getEnv().storageProvider !== "local") return new Response("Not found", { status: 404 });
  const { path: parts } = await ctx.params;
  const objectPath = parts.join("/");
  const url = new URL(request.url);
  if (!verifySignedFile(objectPath, url.searchParams.get("exp"), url.searchParams.get("sig"))) {
    return new Response("Forbidden", { status: 403 });
  }
  const root = localStorageRoot();
  const file = path.resolve(/*turbopackIgnore: true*/ root, objectPath);
  if (!file.startsWith(root + path.sep)) return new Response("Forbidden", { status: 403 });
  try {
    const bytes = await fs.readFile(file);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": TYPES[objectPath.split(".").pop() ?? ""] ?? "application/octet-stream",
        "cache-control": "private, max-age=600",
        "x-content-type-options": "nosniff",
        "content-disposition": "inline",
        "content-security-policy": "default-src 'none'",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
