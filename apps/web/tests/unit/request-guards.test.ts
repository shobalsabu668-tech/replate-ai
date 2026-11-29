import { describe, expect, it } from "vitest";
import { pickClientIp } from "@/lib/client-ip";
import { rejectOversizedUpload } from "@/lib/upload-limit";

describe("pickClientIp", () => {
  it("takes the single entry Vercel sets", () => {
    expect(pickClientIp("203.0.113.7", null, 1)).toBe("203.0.113.7");
  });

  it("ignores hops the client prepended itself", () => {
    // The client sent "X-Forwarded-For: 1.2.3.4"; the trusted proxy appended the real address.
    expect(pickClientIp("1.2.3.4, 203.0.113.7", null, 1)).toBe("203.0.113.7");
    expect(pickClientIp("1.2.3.4, 203.0.113.7, 10.0.0.2", null, 2)).toBe("203.0.113.7");
  });

  it("uses the leftmost entry when there are fewer hops than trusted proxies", () => {
    expect(pickClientIp("203.0.113.7", null, 3)).toBe("203.0.113.7");
  });

  it("ignores the header when no proxy is trusted", () => {
    expect(pickClientIp("1.2.3.4", "198.51.100.9", 0)).toBe("198.51.100.9");
    expect(pickClientIp("1.2.3.4", null, 0)).toBe("unknown");
  });

  it("falls back to X-Real-IP, then 'unknown'", () => {
    expect(pickClientIp(null, "198.51.100.9", 1)).toBe("198.51.100.9");
    expect(pickClientIp(" , ", null, 1)).toBe("unknown");
  });
});

describe("rejectOversizedUpload", () => {
  const req = (length?: string) =>
    new Request("http://localhost/upload", { method: "POST", headers: length === undefined ? {} : { "content-length": length } });

  it("requires a declared size", async () => {
    expect(rejectOversizedUpload(req(), 1000, "too big")?.status).toBe(411);
    expect(rejectOversizedUpload(req("abc"), 1000, "too big")?.status).toBe(400);
  });

  it("rejects declared sizes over the limit plus multipart overhead", async () => {
    const res = rejectOversizedUpload(req(String(1000 + 64 * 1024 + 1)), 1000, "too big");
    expect(res?.status).toBe(413);
    expect(await res?.json()).toEqual({ ok: false, error: "too big" });
  });

  it("allows uploads within the limit", () => {
    expect(rejectOversizedUpload(req("1200"), 1000, "too big")).toBeNull();
  });
});
