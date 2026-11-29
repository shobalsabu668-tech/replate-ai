// Records the demo video's scenes from the running app (and the slide deck),
// timed to the narration in timings.json. Frames come from Chrome's
// compositor via the DevTools screencast and are stored per scene.
//
//   node record.mjs                 -> all scenes
//   node record.mjs s05-list-match  -> only the named scenes
//
// Env: BASE (default http://localhost:3390), DEMO_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRAMES = path.join(HERE, "frames");
const STATE = path.join(HERE, "state.json");
const BASE = process.env.BASE ?? "http://localhost:3390";
const timings = JSON.parse(fs.readFileSync(path.join(HERE, "timings.json"), "utf8"));
const only = new Set(process.argv.slice(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {};
const saveState = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
const LISTING = "Beef lasagne trays";

// ---------------------------------------------------------------------------
// Browser and accounts
// ---------------------------------------------------------------------------
const browser = await chromium.launch({
  headless: true,
  // --force-device-scale-factor makes the screencast deliver 1920×1080 frames for the 1280×720 layout.
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars", "--force-color-profile=srgb", "--force-device-scale-factor=1.5"],
});
const contextOptions = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, timezoneId: "Europe/London", locale: "en-GB", colorScheme: "light" };

/** A visible cursor and click ripple for app pages (headless screenshots have no cursor). */
const cursorScript = () => {
  const ensure = () => {
    if (!document.documentElement || document.getElementById("__demo_cursor")) return;
    const c = document.createElement("div");
    c.id = "__demo_cursor";
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 2.5 L4 21 L9 16.4 L12.6 24 L15.9 22.5 L12.4 15.2 L19.2 15.2 Z" fill="#14241b" stroke="#ffffff" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, { position: "fixed", left: "-40px", top: "-40px", zIndex: "2147483647", pointerEvents: "none", transform: "translate(-4px,-2px)", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.35))" });
    document.documentElement.appendChild(c);
    try {
      const last = JSON.parse(sessionStorage.getItem("__cursor") || "null");
      if (last) { c.style.left = last.x + "px"; c.style.top = last.y + "px"; }
    } catch {}
  };
  const ripple = (x, y) => {
    const r = document.createElement("div");
    Object.assign(r.style, { position: "fixed", left: x - 18 + "px", top: y - 18 + "px", width: "36px", height: "36px", borderRadius: "50%", border: "2.5px solid rgba(22,132,81,.85)", background: "rgba(199,232,155,.25)", zIndex: "2147483646", pointerEvents: "none", transform: "scale(.4)", opacity: "1", transition: "transform 420ms ease-out, opacity 420ms ease-out" });
    document.documentElement.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = "scale(1.25)"; r.style.opacity = "0"; });
    setTimeout(() => r.remove(), 480);
  };
  addEventListener("mousemove", (e) => {
    ensure();
    const c = document.getElementById("__demo_cursor");
    if (c) { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }
    try { sessionStorage.setItem("__cursor", JSON.stringify({ x: e.clientX, y: e.clientY })); } catch {}
  }, true);
  addEventListener("mousedown", (e) => ripple(e.clientX, e.clientY), true);
  addEventListener("load", () => setTimeout(ensure, 400));
};

async function appContext(email, password) {
  const ctx = await browser.newContext(contextOptions);
  await ctx.addInitScript(cursorScript);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
  return page;
}

// ---------------------------------------------------------------------------
// Screencast recording
// ---------------------------------------------------------------------------
async function record(page, id, fn) {
  const dir = path.join(FRAMES, id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = `${String(frames.length).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(data, "base64"));
    frames.push({ file, t: metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  // Nudge a repaint so the first frame arrives immediately.
  const nudge = () => page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:.01;z-index:-1"; document.documentElement.appendChild(d); setTimeout(() => d.remove(), 120); }).catch(() => {});
  const t0 = Date.now() / 1000;
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  await nudge();
  const cues = timings[id].cues;
  // marks[i] = when narration line i will start in this scene. A line never
  // starts before its planned time, and if the visuals for it run late, the
  // line (and every later one) moves with them, so voice and picture stay in sync.
  const marks = [];
  const planned = (i) => (i === 0 ? cues[0].start : (marks[i - 1] ?? cues[i - 1].start) + (cues[i].start - cues[i - 1].start));
  const clock = {
    /** Wait until `sec` seconds into the scene (never earlier). */
    at: async (sec) => { const wait = (t0 + sec) * 1000 - Date.now(); if (wait > 0) await sleep(wait); },
    /** Visuals for line i start now (or at its planned time minus `lead`); the line follows `lead` s later. */
    cue: async (i, lead = 0.15) => {
      const p = planned(i);
      await clock.at(Math.max(0, p - lead));
      marks[i] = Math.max(p, clock.now() + lead);
    },
    now: () => Date.now() / 1000 - t0,
    duration: timings[id].duration,
  };
  const started = Date.now();
  await fn(clock);
  for (let i = 0; i < cues.length; i++) if (marks[i] === undefined) marks[i] = planned(i);
  const last = cues.length - 1;
  const end = marks[last] + (clock.duration - cues[last].start);
  await clock.at(end);
  await nudge();
  await sleep(150);
  const t1 = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  await sleep(250);
  await cdp.detach().catch(() => {});
  fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify({ t0, t1, marks, frames }, null, 1));
  const took = (Date.now() - started) / 1000;
  const drift = marks.map((m, i) => (m - cues[i].start).toFixed(1)).join(" ");
  console.log(`${id}: ${frames.length} frames, ${took.toFixed(1)}s (narration ${clock.duration.toFixed(1)}s), line delays: ${drift}`);
}

// ---------------------------------------------------------------------------
// Interaction helpers (smooth, visible motion)
// ---------------------------------------------------------------------------
const pointer = new WeakMap();
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

async function glide(page, x, y, ms = 520) {
  const from = pointer.get(page) ?? { x: 900, y: 420 };
  const steps = Math.max(10, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const e = ease(i / steps);
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
    await sleep(ms / steps);
  }
  pointer.set(page, { x, y });
}

async function scrollTo(page, target, { offset = 96, ms = 850 } = {}) {
  const y = typeof target === "number" ? target : await target.evaluate((el, off) => el.getBoundingClientRect().top + window.scrollY - off, offset);
  await page.evaluate(async ({ y, ms }) => {
    const max = document.documentElement.scrollHeight - innerHeight;
    const start = scrollY;
    const dist = Math.max(0, Math.min(y, max)) - start;
    if (Math.abs(dist) < 2) return;
    const t0 = performance.now();
    const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    await new Promise((done) => {
      const step = (now) => {
        const p = Math.min(1, (now - t0) / ms);
        scrollTo(0, start + dist * ease(p));
        if (p < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
  }, { y, ms });
}

async function inView(page, locator, opts) {
  const box = await locator.boundingBox();
  if (!box || box.y < 70 || box.y + box.height > 690) await scrollTo(page, locator, opts);
}

async function hover(page, locator, ms = 520, opts) {
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  await inView(page, locator, opts);
  const b = await locator.boundingBox();
  await glide(page, b.x + Math.min(b.width / 2, 60), b.y + b.height / 2, ms);
}

async function click(page, locator, ms = 520, opts) {
  await hover(page, locator, ms, opts);
  await sleep(110);
  const { x, y } = pointer.get(page);
  await page.mouse.down();
  await sleep(70);
  await page.mouse.up();
  await sleep(60);
  return { x, y };
}

async function type(page, locator, text, delay = 28) {
  await click(page, locator);
  await page.keyboard.type(text, { delay });
}

async function toast(page, text) {
  await page.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor({ state: "visible", timeout: 30_000 });
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------
let anon, biz, rec, adm;
const slidesUrl = pathToFileURL(path.join(HERE, "slides.html")).href;

async function slide(id, slideId) {
  await anon.goto("about:blank");
  await anon.goto(`${slidesUrl}#${slideId}`);
  await anon.evaluate((sid) => window.showSlide(sid), slideId);
  await anon.evaluate(() => document.fonts.ready);
  await sleep(500);
  await record(anon, id, async (c) => {
    for (let i = 0; i < timings[id].cues.length; i++) {
      await c.cue(i, i === 0 ? 0.45 : 0.25);
      await anon.evaluate((n) => window.cue(n), i);
    }
  });
}

/** Monday after next weekend day, 14:00 London: a deadline every demo recipient's hours can meet. */
function deadlineValue() {
  const now = new Date();
  const london = new Date(now.toLocaleString("en-US", { timeZone: "Europe/London" }));
  const d = new Date(london);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); // next Monday
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`;
}

const SCENES = {
  "s01-title": () => slide("s01-title", "title"),
  "s02-problem": () => slide("s02-problem", "problem"),

  "s03-loop": async () => {
    await anon.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await sleep(4500);
    await record(anon, "s03-loop", async (c) => {
      await c.at(1.6);
      // Scroll through the story: Predict, Rescue, Measure.
      const h = await anon.evaluate(() => innerHeight);
      for (let k = 1; k <= 6; k++) {
        await scrollTo(anon, Math.round(h * 0.9 * k), { ms: 1350 });
        await sleep(250);
      }
    });
  },

  "s04-predict": async () => {
    await biz.goto(`${BASE}/app/business/forecasts`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(biz, "s04-predict", async (c) => {
      await c.cue(0);
      await hover(biz, biz.getByRole("heading", { name: /Predict AI/ }), 600);
      await sleep(500);
      await scrollTo(biz, biz.getByText("Historical demand", { exact: true }), { ms: 1100, offset: 120 });
      await c.cue(1);
      await scrollTo(biz, biz.getByRole("heading", { name: "Model evaluation" }), { ms: 1100, offset: 110 });
      await hover(biz, biz.getByRole("cell", { name: /Historical average/ }).first(), 600);
      await sleep(900);
      await hover(biz, biz.getByRole("cell", { name: /Random forest/ }).first(), 600);
      await c.cue(2);
      await scrollTo(biz, biz.getByRole("heading", { name: "Forecasts and preparation recommendations" }), { ms: 1100, offset: 110 });
      await hover(biz, biz.getByRole("columnheader", { name: "Prepare" }), 600);
      await sleep(700);
      await hover(biz, biz.locator("tbody tr").filter({ hasText: "portions" }).first().locator("td").nth(4), 500);
      await c.cue(3);
      await scrollTo(biz, biz.getByText("Forecast & preparation recommendation", { exact: true }), { ms: 1200, offset: 150 });
      await glide(biz, 380, 470, 900);
    });
  },

  "s05-list-match": async () => {
    await biz.goto(`${BASE}/app/business/surplus/new`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(biz, "s05-list-match", async (c) => {
      await c.cue(0);
      await type(biz, biz.getByLabel("Title"), LISTING, 26);
      await type(biz, biz.getByLabel("Ingredients"), "Pasta, beef ragu, bechamel sauce, cheese", 10);
      await biz.getByLabel("Quantity").fill("15");
      await biz.getByLabel("Collection deadline").fill(deadlineValue());
      await c.cue(1, 0.3);
      await click(biz, biz.getByRole("button", { name: "Suggest from text" }), 450);
      await sleep(350);
      await click(biz, biz.getByRole("button", { name: "Apply", exact: true }).first(), 420);
      await sleep(200);
      await click(biz, biz.getByRole("button", { name: "Add", exact: true }).first(), 380);
      await sleep(200);
      await click(biz, biz.getByRole("radio", { name: /Refrigerated/ }), 420, { offset: 200, ms: 700 });
      await click(biz, biz.getByRole("checkbox", { name: /allergen information above is complete/ }), 480, { offset: 260, ms: 700 });
      await click(biz, biz.getByRole("checkbox", { name: /prepared, stored and handled/ }), 340);
      await click(biz, biz.getByRole("button", { name: "Publish to recipients" }), 420);
      await biz.waitForURL(/\/app\/business\/surplus\/[0-9a-f-]{36}$/, { timeout: 30_000 });
      state.listingUrl = new URL(biz.url()).pathname;
      saveState();
      const notEligible = biz.locator("summary").filter({ hasText: "Not eligible" });
      await notEligible.first().waitFor({ timeout: 30_000 });
      await c.cue(2, 0.4);
      await scrollTo(biz, notEligible, { ms: 1000, offset: 420 });
      await click(biz, notEligible, 500);
      await sleep(400);
      await hover(biz, biz.locator("details[open] li").first(), 600);
      await sleep(1200);
      await c.cue(3, 0.3);
      const card = biz.locator("li").filter({ hasText: "Demo Community Kitchen" }).filter({ has: biz.getByRole("button", { name: "Send offer" }) }).first();
      await scrollTo(biz, card, { ms: 900, offset: 140 });
      await hover(biz, card.locator("[aria-label^='Match score']").first(), 500);
      await sleep(500);
      await click(biz, card.getByRole("button", { name: "Send offer" }), 450);
      await click(biz, biz.getByRole("dialog").getByRole("button", { name: "Send offer" }), 450);
      await toast(biz, "Offer sent");
      await sleep(250);
      await glide(biz, 1090, 240, 800); // rest the cursor away from the next card's button
    });
  },

  "s06-recipient": async () => {
    await rec.goto(`${BASE}/app/recipient/donations?tab=offers`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(rec, "s06-recipient", async (c) => {
      const offer = rec.locator("li").filter({ hasText: LISTING }).first();
      await c.cue(0);
      await hover(rec, offer, 700);
      await sleep(400);
      await c.cue(1, 0.2);
      await click(rec, offer.getByRole("button", { name: "Accept" }), 500);
      await click(rec, rec.getByRole("dialog").getByRole("button", { name: "Accept" }), 450);
      await rec.waitForURL(/\/app\/donations\/[0-9a-f-]{36}$/, { timeout: 30_000 });
      state.donationUrl = new URL(rec.url()).pathname;
      saveState();
      await sleep(500);
      await c.cue(2, 0.3);
      await click(rec, rec.getByRole("button", { name: "Schedule pickup" }), 450);
      await click(rec, rec.getByRole("dialog").getByRole("button", { name: "Save pickup time" }), 450);
      await toast(rec, "Pickup scheduled");
      await click(rec, rec.getByRole("button", { name: "Confirm collection" }), 450);
      await click(rec, rec.getByRole("dialog").getByRole("button", { name: "Confirm" }), 450);
      await toast(rec, /Waiting for the other organization/);
      await sleep(700);
    });
  },

  "s07-verify": async () => {
    await biz.goto(`${BASE}${state.donationUrl}`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(biz, "s07-verify", async (c) => {
      await c.cue(0);
      await click(biz, biz.getByRole("button", { name: "Confirm handover" }), 600);
      await click(biz, biz.getByRole("dialog").getByRole("button", { name: "Confirm" }), 450);
      await toast(biz, "recorded as redistributed");
      await hover(biz, biz.getByText(/verified as redistributed/).first(), 600);
      await c.cue(1, 0.3);
      await click(biz, biz.getByRole("link", { name: "Analytics" }).first(), 600);
      await biz.waitForURL(/\/analytics/, { timeout: 30_000 });
      await biz.getByRole("heading", { name: "Impact analytics" }).waitFor();
      await hover(biz, biz.locator("div").filter({ hasText: /^Redistributed food/ }).first(), 700);
    });
  },

  "s08-waste": async () => {
    await biz.goto(`${BASE}/app/business/waste-logs`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(biz, "s08-waste", async (c) => {
      await c.cue(0);
      await click(biz, biz.getByRole("button", { name: "Record waste" }), 500);
      const dialog = biz.getByRole("dialog");
      await type(biz, dialog.getByLabel("Food item"), "Lasagne trimmings", 22);
      await type(biz, dialog.getByLabel("Discarded"), "2.5", 40);
      await click(biz, dialog.getByLabel("Where it went"), 450);
      await click(biz, biz.getByRole("option", { name: "Compost" }), 420);
      await click(biz, dialog.getByRole("button", { name: "Save" }), 450);
      await toast(biz, "Waste recorded");
      await scrollTo(biz, biz.getByRole("heading", { name: "Where it went" }), { ms: 1100, offset: 100 });
      await hover(biz, biz.getByText("Compost", { exact: true }).first(), 500);
      await c.cue(1, 0.3);
      await click(biz, biz.getByRole("link", { name: "Analytics" }).first(), 600);
      await biz.waitForURL(/\/analytics/, { timeout: 30_000 });
      await biz.getByRole("heading", { name: "Food recovery hierarchy" }).waitFor();
      await sleep(300);
      await scrollTo(biz, biz.getByRole("heading", { name: "Food recovery hierarchy" }), { ms: 1200, offset: 90 });
      for (const t of ["Prevent: prepare less", "Redistribute to people", "Recover: animal feed, compost, digestion", "Dispose: landfill, incineration, drain"]) {
        await hover(biz, biz.getByText(t).first(), 520);
        await sleep(650);
      }
    });
  },

  "s09-analyst": async () => {
    await biz.goto(`${BASE}/app/assistant`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(biz, "s09-analyst", async (c) => {
      await c.cue(0);
      await type(biz, biz.getByLabel("Your question"), "How much of our waste was kept out of landfill?", 24);
      await c.cue(1, 0.6);
      await biz.keyboard.press("Enter");
      await biz.getByText(/kept out of disposal/).last().waitFor({ timeout: 30_000 });
      await sleep(600);
      await hover(biz, biz.getByText(/kept out of disposal/).last(), 700);
      await sleep(1200);
      const ref = biz.getByRole("link", { name: /Waste logs/ }).last();
      if (await ref.count()) await hover(biz, ref, 600);
    });
  },

  "s10-admin": async () => {
    await adm.goto(`${BASE}/admin/organizations?status=pending`, { waitUntil: "networkidle" });
    await sleep(800);
    await record(adm, "s10-admin", async (c) => {
      await c.cue(0);
      await click(adm, adm.getByRole("link", { name: "Demo Hostel Canteen" }), 600);
      await adm.getByRole("button", { name: "Verify" }).first().waitFor({ timeout: 30_000 });
      await hover(adm, adm.getByRole("button", { name: "Verify" }).first(), 600);
      await sleep(900);
      await click(adm, adm.getByRole("link", { name: /Audit log/ }).first(), 600);
      await adm.waitForURL(/audit-logs/, { timeout: 30_000 });
      await sleep(300);
      await glide(adm, 760, 380, 700);
    });
  },

  "s11-built": () => slide("s11-built", "built"),
  "s12-quality": () => slide("s12-quality", "quality"),
  "s13-close": () => slide("s13-close", "close"),
};

// ---------------------------------------------------------------------------
const order = Object.keys(SCENES).filter((id) => only.size === 0 || only.has(id));
const needs = (prefix) => order.some((id) => prefix.includes(id));
anon = await (await browser.newContext({ ...contextOptions })).newPage();
if (needs(["s04-predict", "s05-list-match", "s07-verify", "s08-waste", "s09-analyst"])) biz = await appContext("business.demo@replate.example", process.env.DEMO_PASSWORD);
if (needs(["s06-recipient"])) rec = await appContext("recipient.demo@replate.example", process.env.DEMO_PASSWORD);
if (needs(["s10-admin"])) adm = await appContext(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);

for (const id of order) {
  try {
    await SCENES[id]();
  } catch (error) {
    console.error(`${id} FAILED: ${String(error).split("\n")[0]}`);
    const page = { "s03-loop": anon }[id] ?? (id === "s06-recipient" ? rec : id === "s10-admin" ? adm : id.startsWith("s0") ? biz : anon);
    if (page) await page.screenshot({ path: path.join(HERE, `fail-${id}.png`) }).catch(() => {});
    process.exitCode = 1;
    break;
  }
}
await browser.close();
