// Record the REPLATE AI demo in a real, clean Brave window, from the new tab page to the end card.
// Desktop Duplication (ddagrab) captures the maximised window at 60 fps while Playwright drives the
// app over CDP. The script logs, in wall-clock seconds, where each kept segment, narration line,
// camera move and sync flash falls (work/timeline.json); compose.mjs edits the capture from it.
//
//   node record.mjs          the real take: takes over the screen for about four minutes
//   node record.mjs --dry    the same script in an invisible browser, with a still per line (work/dry)
//
// Needs: the app on BASE with SHOW_DEMO_CREDENTIALS=true, freshly seeded (npm run db:seed);
// the narration manifest from tts.py. Env: BASE (http://localhost:3390), DSF (1.25), FFMPEG, BRAVE.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { chromium, prepareProfile, openBrave, closeBrave, sleep, FF, WORK } from "./brave.mjs";

const BASE = process.env.BASE ?? "http://localhost:3390";
const DSF = Number(process.env.DSF ?? 1.25);
const DRY = process.env.DRY === "1" || process.argv.includes("--dry");
const WIN_W = 1920, WIN_H = 1032; // the maximised window on a 1920×1080 screen
const LISTING = "Beef lasagne trays";

const manifest = JSON.parse(readFileSync(WORK + "narration/manifest.json", "utf8"));
const lineSecs = (scene, i) => {
  const m = manifest.find((x) => x.scene === scene && x.index === i);
  if (!m) throw new Error(`no narration line ${scene}-${i}`);
  return m.seconds;
};
const now = () => (performance.timeOrigin + performance.now()) / 1000;
const T0 = now();
const log = (...a) => console.log(`[${(now() - T0).toFixed(1).padStart(6)}s]`, ...a);
const STILLS = WORK + "dry/";
if (DRY) {
  rmSync(STILLS, { recursive: true, force: true });
  mkdirSync(STILLS, { recursive: true });
} else {
  await prepareProfile();
  log("profile ready");
}

// ---------------------------------------------------------------- timeline
const segments = []; // { start, end, scene }
const cues = []; // { scene, index, t }
const camera = []; // { t, z, cx, cy, ms }  (window pixels; z relative to the base framing)
const flashes = []; // t
const marks = []; // { t, name }
let OFFY = 104; // window y of the page's top edge (tab strip + toolbar), in window pixels

function roll(scene) {
  segments.push({ start: now(), end: null, scene });
  log("roll", scene);
}
function cut() {
  segments[segments.length - 1].end = now();
  log("cut");
  saveTimeline();
}
function saveTimeline() {
  const done = segments.filter((s) => s.end !== null);
  writeFileSync(
    WORK + (DRY ? "timeline-dry.json" : "timeline.json"),
    JSON.stringify({ segments: done, cues: cues.filter((c) => done.some((s) => c.t >= s.start && c.t <= s.end)), camera, flashes, marks, offy: OFFY, dsf: DSF }, null, 1),
  );
}
let page; // set once the browser is up
/** Start a narration line now; resolves when it has finished (plus a short breath). */
function say(scene, index, breathMs = 350) {
  cues.push({ scene, index, t: now() });
  const secs = lineSecs(scene, index);
  log(`line ${scene}-${index} (${secs.toFixed(1)}s)`);
  if (DRY) setTimeout(() => page.screenshot({ path: `${STILLS}${scene}-${index}.png` }).catch(() => {}), secs * 600);
  return sleep(secs * 1000 + breathMs);
}
function cam(z, cx = WIN_W / 2, cy = 516, ms = 900) {
  camera.push({ t: now(), z, cx, cy, ms });
}
const camBase = (ms = 900) => cam(1, WIN_W / 2, 516, ms);

// ---------------------------------------------------------------- capture
const capture = DRY
  ? null
  : spawn(
      FF,
      [
        "-hide_banner", "-loglevel", "warning", "-y",
        "-filter_complex", `ddagrab=output_idx=0:draw_mouse=0:framerate=60:offset_x=0:offset_y=0:video_size=${WIN_W}x${WIN_H},hwdownload,format=bgra`,
        "-c:v", "h264_nvenc", "-preset", "p4", "-tune", "hq", "-profile:v", "high444p", "-rc", "constqp", "-qp", "15", "-g", "120", "-bf", "0",
        WORK + "capture.mkv",
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
if (capture) {
  await sleep(1500);
  log("capture started");
}

// ---------------------------------------------------------------- browser
let b;
if (DRY) {
  const br = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars"] });
  const ctx = await br.newContext({ viewport: { width: Math.round(WIN_W / DSF), height: Math.round((WIN_H - OFFY) / DSF) }, deviceScaleFactor: DSF, locale: "en-GB" });
  b = { browser: br, context: ctx, page: await ctx.newPage(), win: () => "dry", proc: { exitCode: 0, kill() {} } };
  await b.page.goto("about:blank");
} else {
  b = await openBrave("", DSF);
}
page = b.page;
const context = b.context;

async function stopEverything(code) {
  try { saveTimeline(); } catch {}
  if (capture) {
    capture.stdin.write("q");
    await new Promise((r) => { capture.on("exit", r); setTimeout(r, 8000); });
  }
  try { if (DRY) await b.browser.close(); else await closeBrave(b); } catch {}
  process.exit(code);
}
// If any step fails: keep what was recorded, stop the capture cleanly, close the window.
for (const ev of ["uncaughtException", "unhandledRejection"]) {
  process.on(ev, async (e) => {
    log("FAILED:", String(e?.message ?? e).split("\n")[0]);
    await page.screenshot({ path: WORK + "failed.png" }).catch(() => {});
    await stopEverything(1);
  });
}

// The demo is set in London: same clock as the demo organizations' pickup hours.
const tz = await context.newCDPSession(page);
await tz.send("Emulation.setTimezoneOverride", { timezoneId: "Europe/London" });

/** A visible pointer and click ripple on app pages (the public site draws its own 3D plate cursor). */
await context.addInitScript(() => {
  const publicSite = () => !!document.querySelector(".marketing-root") || document.documentElement.classList.contains("plate-cursor");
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
    c.style.display = publicSite() ? "none" : "block";
  };
  const ripple = (x, y) => {
    if (publicSite()) return;
    const r = document.createElement("div");
    Object.assign(r.style, { position: "fixed", left: x - 18 + "px", top: y - 18 + "px", width: "36px", height: "36px", borderRadius: "50%", border: "2.5px solid rgba(22,132,81,.85)", background: "rgba(199,232,155,.25)", zIndex: "2147483646", pointerEvents: "none", transform: "scale(.4)", opacity: "1", transition: "transform 420ms ease-out, opacity 420ms ease-out" });
    document.documentElement.appendChild(r);
    requestAnimationFrame(() => { r.style.transform = "scale(1.25)"; r.style.opacity = "0"; });
    setTimeout(() => r.remove(), 480);
  };
  addEventListener("mousemove", (e) => {
    ensure();
    const c = document.getElementById("__demo_cursor");
    if (c) {
      c.style.display = publicSite() ? "none" : "block";
      c.style.left = e.clientX + "px";
      c.style.top = e.clientY + "px";
    }
    try { sessionStorage.setItem("__cursor", JSON.stringify({ x: e.clientX, y: e.clientY })); } catch {}
  }, true);
  addEventListener("mousedown", (e) => ripple(e.clientX, e.clientY), true);
  addEventListener("load", () => setTimeout(ensure, 300));
});

await sleep(900);
log("window", b.win("top"));
if (!DRY) b.win("cursor", ["-X", "1300", "-Y", "14"]); // park the real pointer on the empty tab strip
await sleep(1400);

/** Sync flash: a full-page magenta frame whose capture time pins the wall clock. Off camera only. */
async function flash() {
  try {
    await page.evaluate(
      () =>
        new Promise((res) => {
          const d = document.createElement("div");
          d.id = "__sync";
          d.style.cssText = "position:fixed;inset:0;background:#ff00ff;z-index:2147483647;pointer-events:none";
          document.documentElement.appendChild(d);
          requestAnimationFrame(() => requestAnimationFrame(() => res()));
        }),
    );
    flashes.push(now());
    await sleep(300);
    await page.evaluate(() => document.getElementById("__sync")?.remove());
    await sleep(250);
  } catch (e) {
    log("flash failed", e.message.split("\n")[0]);
  }
}

// ---------------------------------------------------------------- pointer, scrolling, typing (page CSS pixels)
let pos = { x: 760, y: 560 };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, z) => Math.max(a, Math.min(z, v));

async function glide(to, ms = 800, arc = 0.12) {
  const from = { ...pos };
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len, py = dx / len;
  const start = Date.now();
  for (;;) {
    const raw = Math.min(1, (Date.now() - start) / ms);
    const t = ease(raw);
    const bow = Math.sin(Math.PI * t) * arc * Math.min(len, 600);
    pos = { x: from.x + dx * t + px * bow, y: from.y + dy * t + py * bow };
    await page.mouse.move(pos.x, pos.y);
    if (raw >= 1) break;
    await sleep(8);
  }
}
async function drift(ms, radius = 26) {
  const c = { ...pos };
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const a = (Date.now() - t0) / 900;
    pos = { x: c.x + Math.sin(a) * radius, y: c.y + Math.sin(a * 1.3) * radius * 0.5 };
    await page.mouse.move(pos.x, pos.y);
    await sleep(16);
  }
}
const viewH = () => page.evaluate(() => innerHeight);
/** Eased scroll driven frame by frame (also overrides the public site's CSS smooth scrolling). */
async function scrollToY(y, ms = 900) {
  await page.evaluate(
    async ({ y, ms }) => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const start = scrollY;
      const dist = Math.max(0, Math.min(y, max)) - start;
      if (Math.abs(dist) < 2) return;
      const t0 = performance.now();
      const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
      await new Promise((done) => {
        const step = (t) => {
          const p = Math.min(1, (t - t0) / ms);
          window.scrollTo({ top: start + dist * ease(p), behavior: "instant" });
          if (p < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      });
    },
    { y, ms },
  );
}
async function scrollToEl(locator, offset = 110, ms = 900) {
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  const y = await locator.evaluate((el, off) => el.getBoundingClientRect().top + scrollY - off, offset);
  await scrollToY(y, ms);
}
async function inView(locator, offset = 160) {
  await locator.waitFor({ state: "visible", timeout: 30_000 });
  const bb = await locator.boundingBox();
  const vh = await viewH();
  if (!bb || bb.y < 72 || bb.y + bb.height > vh - 36) await scrollToEl(locator, offset, 800);
}
async function centre(locator, dx = 0, dy = 0) {
  await inView(locator);
  const bb = await locator.boundingBox();
  if (!bb) throw new Error("no box for " + locator);
  return { x: bb.x + Math.min(bb.width / 2, 90) + dx, y: bb.y + bb.height / 2 + dy };
}
async function hover(locator, ms = 750) {
  await glide(await centre(locator), ms);
}
async function click(locator, ms = 750) {
  await glide(await centre(locator), ms);
  await sleep(170);
  await page.mouse.down();
  await sleep(85);
  await page.mouse.up();
  await sleep(90);
}
async function typeSlow(text, base = 45) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await sleep(base + Math.random() * base);
  }
}
async function typeInto(locator, text, base = 45) {
  await click(locator);
  await typeSlow(text, base);
}
async function toast(text) {
  await page.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor({ state: "visible", timeout: 30_000 });
}
const heading = (name) => page.getByRole("heading", { name }).first();
const sectionOf = (name) => page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) }).last();
const navLink = (name) => page.getByRole("link", { name, exact: true }).first();

// ---------------------------------------------------------------- camera helpers (window pixels)
/** Zoom so the union of these elements fills the frame (capped), centred on it. */
async function zoomFit(locators, { maxZ = 1.4, pad = 60, ms = 900, dx = 0, dy = 0 } = {}) {
  const bbs = [];
  for (const l of locators) {
    const bb = await l.boundingBox();
    if (bb) bbs.push(bb);
  }
  if (!bbs.length) return;
  const x0 = Math.min(...bbs.map((q) => q.x)) * DSF, y0 = Math.min(...bbs.map((q) => q.y)) * DSF + OFFY;
  const x1 = Math.max(...bbs.map((q) => q.x + q.width)) * DSF, y1 = Math.max(...bbs.map((q) => q.y + q.height)) * DSF + OFFY;
  const s = Math.min(1920 / (x1 - x0 + 2 * pad), 1080 / (y1 - y0 + 2 * pad));
  const z = clamp(s / 0.94, 1, maxZ);
  cam(+z.toFixed(3), (x0 + x1) / 2 + dx, (y0 + y1) / 2 + dy, ms);
}

// ---------------------------------------------------------------- accounts
/** Monday 14:00 in London, next week or tomorrow: a deadline every demo recipient's hours can meet. */
function deadlineValue() {
  const london = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/London" }));
  const d = new Date(london);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T14:00`;
}
/** Off camera: sign out and back in as one of the demo accounts. */
async function switchTo(which) {
  await context.clearCookies();
  await page.goto(BASE + "/login");
  await page.getByRole("button", { name: `Use ${which} demo` }).click();
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL((u) => u.pathname.startsWith("/app"), { timeout: 60_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
}

// ================================================================ the film
await flash(); // on Brave's new tab page
await sleep(400);

// 0. Brave opens, the address is typed, the home page loads ---------------------------
roll("open");
camBase(10);
await sleep(1000); // the window "opens" over these frames in the edit
let line = say("open", 0);
await sleep(900);
let typed = "";
try {
  typed = b.win("type", ["-Text", "localhost:3390"]);
} catch (e) {
  typed = "failed: " + String(e.stdout ?? e.message).trim();
}
log("omnibox", typed);
if (!typed.startsWith("typed")) await page.goto(BASE + "/");
await page.waitForURL(BASE + "/", { timeout: 20_000 });
await page.getByRole("heading", { level: 1 }).waitFor();
OFFY = Math.round(WIN_H - (await viewH()) * DSF);
log("page offset", OFFY, "time zone", await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
pos = { x: 180, y: 640 };
await page.mouse.move(pos.x, pos.y);
await glide({ x: 620, y: 520 }, 1600, 0.25);
await glide({ x: 1080, y: 400 }, 1800, -0.2);
await line;
line = say("open", 1);
cam(1.08, 700, 560, 4200); // a slow push towards the headline
await glide({ x: 1180, y: 470 }, 2200, 0.2);
await drift(1200, 20);
await line;

// 1. The story on the home page: problem, predict, rescue, measure ---------------------
camBase(900);
line = say("story", 0);
await scrollToEl(heading(/wasted/), 140, 1800);
await sleep(1500);
await scrollToEl(heading(/find a home/), 180, 1500);
await line;
line = say("story", 1);
await scrollToEl(heading(/never cooked/), 140, 1700);
await drift(1500, 24);
await line;
line = say("story", 2);
await scrollToEl(heading(/only where it can be/), 140, 1700);
await drift(1500, 24);
await line;
line = say("story", 3);
await scrollToEl(heading(/One group gets it/), 140, 1700);
await drift(800, 20);
await line;

// 2. Sign in to the demo restaurant ------------------------------------------------------
line = say("login", 0);
await click(page.getByRole("link", { name: "Log in", exact: true }).first(), 1100);
const useBusiness = page.getByRole("button", { name: "Use business demo" });
await useBusiness.waitFor({ timeout: 20_000 });
await sleep(350);
await zoomFit([page.getByRole("button", { name: "Log in", exact: true }), useBusiness], { maxZ: 1.3, pad: 200 });
await click(useBusiness, 800);
await sleep(350);
await click(page.getByRole("button", { name: "Log in", exact: true }), 700);
camBase(700);
await page.waitForURL((u) => u.pathname.startsWith("/app"), { timeout: 60_000 });
await page.getByRole("heading", { level: 1 }).first().waitFor();
await line;
await drift(900, 20);

// 3. Predict AI ----------------------------------------------------------------------------
await click(navLink("Forecasting"), 900);
const evalSec = sectionOf("Model evaluation");
await evalSec.waitFor({ timeout: 30_000 });
await sleep(500);
line = say("predict", 0);
await scrollToEl(evalSec, 90, 1100);
await zoomFit([evalSec.locator("table").first()], { maxZ: 1.5, pad: 50 });
await hover(evalSec.getByRole("cell", { name: /Historical average/ }).first(), 900);
await sleep(1500);
await hover(evalSec.getByRole("cell", { name: /Random forest/ }).first(), 800);
await line;
const recSec = sectionOf("Forecasts and preparation recommendations");
line = say("predict", 1);
camBase(700);
await scrollToEl(recSec, 90, 1200);
await zoomFit([recSec.locator("header").first(), recSec.locator("tbody tr").nth(4)], { maxZ: 1.4, pad: 40 });
await hover(recSec.getByRole("columnheader", { name: "Prepare" }), 900);
await drift(1200, 18);
await line;
line = say("predict", 2);
camBase(800);
const chartTitle = page.getByText("Forecast & preparation recommendation", { exact: true });
await scrollToEl(chartTitle, 140, 1200);
await glide({ x: 900, y: 430 }, 1200);
await drift(1500, 30);
await line;

// 4. Rescue: list the surplus, Classify AI, Match AI, send the offer ------------------------
await click(navLink("Add Food"), 900);
const title = page.getByLabel("Title");
await title.waitFor();
await sleep(400);
line = say("rescue", 0);
await zoomFit([title, page.getByLabel("Ingredients")], { maxZ: 1.3, pad: 140 });
await typeInto(title, LISTING, 40);
await typeInto(page.getByLabel("Ingredients"), "Pasta, beef ragu, bechamel sauce, cheese", 22);
await typeInto(page.getByLabel("Quantity"), "15", 80);
await page.getByLabel("Collection deadline").fill(deadlineValue());
await line;
line = say("rescue", 1);
camBase(600);
const suggest = page.getByRole("button", { name: "Suggest from text" });
await click(suggest, 800);
const apply = page.getByRole("button", { name: "Apply", exact: true }).first();
await apply.waitFor({ timeout: 20_000 });
const addAllergen = page.getByRole("button", { name: "Add", exact: true }).first();
await zoomFit([apply, addAllergen], { maxZ: 1.3, pad: 160 });
await sleep(500);
await click(apply, 700);
await sleep(250);
await click(addAllergen, 600);
await sleep(300);
camBase(700);
await click(page.getByRole("radio", { name: /Refrigerated/ }), 800);
await click(page.getByRole("checkbox", { name: /allergen information above is complete/ }), 800);
await click(page.getByRole("checkbox", { name: /prepared, stored and handled/ }), 600);
await line;
await click(page.getByRole("button", { name: "Publish to recipients" }), 700);
await page.waitForURL(/\/app\/business\/surplus\/[0-9a-f-]{36}$/, { timeout: 30_000 });
const notEligible = page.locator("summary").filter({ hasText: "Not eligible" }).first();
await notEligible.waitFor({ timeout: 30_000 });
await sleep(500);
line = say("rescue", 2);
await scrollToEl(notEligible, 320, 1100);
await click(notEligible, 800);
await sleep(350);
const reasons = page.locator("details[open]").first();
await zoomFit([reasons], { maxZ: 1.35, pad: 50 });
await hover(page.locator("details[open] li").first(), 700);
await sleep(900);
camBase(700);
const card = page.locator("li").filter({ hasText: "Demo Community Kitchen" }).filter({ has: page.getByRole("button", { name: "Send offer" }) }).first();
await scrollToEl(card, 150, 1000);
await zoomFit([card], { maxZ: 1.35, pad: 60 });
await hover(card.locator("[aria-label^='Match score']").first(), 800);
await line;
line = say("rescue", 3, 250);
await click(card.getByRole("button", { name: "Send offer" }), 700);
await click(page.getByRole("dialog").getByRole("button", { name: "Send offer" }), 700);
await toast("Offer sent");
await line;
camBase(600);
await glide({ x: 1300, y: 200 }, 800);
await sleep(700);
cut();
await flash();

// 5. The community kitchen accepts, schedules and confirms (off camera: switch account) --------
await switchTo("recipient");
await page.goto(BASE + "/app/recipient/donations?tab=offers");
const offer = page.locator("li").filter({ hasText: LISTING }).first();
await offer.waitFor({ timeout: 30_000 });
camBase(10);
pos = { x: 1100, y: 260 };
await page.mouse.move(pos.x, pos.y);
await sleep(900);
await flash();
roll("recipient");
await sleep(500);
line = say("recipient", 0);
await zoomFit([offer], { maxZ: 1.35, pad: 80 });
await hover(offer, 900);
await sleep(400);
await click(offer.getByRole("button", { name: "Accept" }), 700);
await click(page.getByRole("dialog").getByRole("button", { name: "Accept" }), 700);
camBase(700);
await page.waitForURL(/\/app\/donations\/[0-9a-f-]{36}$/, { timeout: 30_000 });
const donationUrl = page.url();
await line;
line = say("recipient", 1, 250);
await click(page.getByRole("button", { name: "Schedule pickup" }), 700);
await click(page.getByRole("dialog").getByRole("button", { name: "Save pickup time" }), 700);
await toast("Pickup scheduled");
await click(page.getByRole("button", { name: "Confirm collection" }), 700);
await click(page.getByRole("dialog").getByRole("button", { name: "Confirm" }), 700);
await toast(/Waiting for the other organization/);
await line;
await sleep(900);
cut();
await flash();

// 6. The restaurant confirms: verified impact -------------------------------------------------
await switchTo("business");
await page.goto(donationUrl);
const confirmHandover = page.getByRole("button", { name: "Confirm handover" });
await confirmHandover.waitFor({ timeout: 30_000 });
camBase(10);
pos = { x: 1100, y: 260 };
await page.mouse.move(pos.x, pos.y);
await sleep(900);
await flash();
roll("verify");
await sleep(400);
line = say("verify", 0);
await click(confirmHandover, 800);
await click(page.getByRole("dialog").getByRole("button", { name: "Confirm" }), 700);
await toast("recorded as redistributed");
const verified = page.getByText(/verified as redistributed/).first();
await zoomFit([verified], { maxZ: 1.35, pad: 140 });
await hover(verified, 800);
await line;
line = say("verify", 1);
camBase(600);
await click(navLink("Analytics"), 900);
await page.getByRole("heading", { name: "Impact analytics" }).waitFor();
const redistributed = page.locator("div").filter({ hasText: /^Redistributed food/ }).first();
await redistributed.waitFor();
await zoomFit([redistributed], { maxZ: 1.35, pad: 160 });
await hover(redistributed, 800);
await line;

// 7. Where the rest went: waste destinations and the food recovery hierarchy --------------------
camBase(600);
await click(navLink("Waste Logs"), 900);
const recordWaste = page.getByRole("button", { name: "Record waste" });
await recordWaste.waitFor();
await sleep(400);
line = say("waste", 0);
await click(recordWaste, 800);
const dialog = page.getByRole("dialog");
await dialog.waitFor();
await sleep(250);
await zoomFit([dialog], { maxZ: 1.3, pad: 30 });
await typeInto(dialog.getByLabel("Food item"), "Lasagne trimmings", 40);
await typeInto(dialog.getByLabel("Discarded"), "2.5", 90);
await click(dialog.getByLabel("Where it went"), 700);
await click(page.getByRole("option", { name: "Compost" }), 600);
await click(dialog.getByRole("button", { name: "Save" }), 700);
await toast("Waste recorded");
camBase(600);
const where = sectionOf("Where it went");
await scrollToEl(where, 100, 1100);
await zoomFit([where], { maxZ: 1.3, pad: 30 });
await hover(where.getByText("Compost", { exact: true }).first(), 700);
await line;
line = say("waste", 1);
camBase(600);
await click(navLink("Analytics"), 900);
const hierarchy = sectionOf("Food recovery hierarchy");
await hierarchy.waitFor({ timeout: 30_000 });
await sleep(300);
await scrollToEl(hierarchy, 90, 1200);
await zoomFit([hierarchy], { maxZ: 1.35, pad: 30 });
for (const t of ["Prevent: prepare less", "Redistribute to people", "Recover: animal feed, compost, digestion", "Dispose: landfill, incineration, drain"]) {
  await hover(hierarchy.getByText(t).first(), 520);
  await sleep(450);
}
await line;

// 8. AI Analyst ---------------------------------------------------------------------------------
camBase(600);
await click(navLink("AI Analyst"), 900);
const question = page.getByLabel("Your question");
await question.waitFor();
await sleep(400);
line = say("analyst", 0);
await zoomFit([question], { maxZ: 1.25, pad: 220, dy: -120 });
await typeInto(question, "How much of our waste was kept out of landfill?", 30);
await page.keyboard.press("Enter");
const answer = page.getByText(/kept out of disposal/).last();
await answer.waitFor({ timeout: 30_000 });
await sleep(300);
await zoomFit([answer], { maxZ: 1.4, pad: 90 });
await hover(answer, 800);
await line;
const sources = page.getByRole("link", { name: /Waste logs/ }).last();
if (await sources.count()) await hover(sources, 700);
await sleep(1200);
cut();
await flash();

// 9. End card over the home page ----------------------------------------------------------------
camBase(10);
await context.clearCookies();
await page.goto(BASE + "/");
await page.getByRole("heading", { level: 1 }).waitFor();
pos = { x: 1150, y: 360 };
await page.mouse.move(pos.x, pos.y);
await sleep(2500);
await flash();
roll("close");
await sleep(600);
marks.push({ t: now(), name: "endcard" });
line = say("close", 0);
await glide({ x: 1260, y: 480 }, 2000, 0.2);
await line;
line = say("close", 1);
await drift(2500, 30);
await line;
line = say("close", 2, 0);
await line;
await drift(2600, 30);
cut();
await flash();
await sleep(500);

// ---------------------------------------------------------------- wrap up
log(`segments ${segments.map((s) => (s.end - s.start).toFixed(1)).join(" + ")} = ${segments.reduce((a, s) => a + s.end - s.start, 0).toFixed(1)}s, flashes ${flashes.length}`);
await stopEverything(0);
