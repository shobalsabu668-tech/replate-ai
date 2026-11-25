const BASE = "https://replate.invalid";

/**
 * Returns `value` only when it is a same-site relative path; otherwise null.
 * Resolving against a fixed origin catches protocol-relative URLs ("//x"),
 * backslash tricks ("/\\x"), embedded tabs/newlines (stripped by browsers)
 * and absolute URLs, preventing open redirects.
 */
export function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 300) return null;
  if (!value.startsWith("/")) return null;
  // Control characters are removed by URL parsers and can turn "/\t/x" into "//x".
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null;
  let parsed: URL;
  try {
    parsed = new URL(value, BASE);
  } catch {
    return null;
  }
  if (parsed.origin !== BASE) return null;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
