// Render the end-card text as three transparent 1920×1080 PNG layers (work/endcard/L1–L3.png),
// set in the site's own fonts (Fraunces, Geist, Geist Mono) by borrowing the running app's home page.
// compose.mjs reveals them one by one while the browser window shrinks to the right.
//
//   BASE=http://localhost:3390 node endcard.mjs
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { WORK } from "./brave.mjs";

const require = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const BASE = process.env.BASE ?? "http://localhost:3390";
const OUT = WORK + "endcard/";
mkdirSync(OUT, { recursive: true });

const MARK = `<svg viewBox="0 0 32 32" width="84" height="84" aria-hidden="true">
  <rect width="32" height="32" rx="9" fill="#153d2b"/>
  <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="none" stroke="#f3efe6" stroke-opacity="0.18"/>
  <circle cx="16" cy="16" r="9" fill="none" stroke-width="2.2" stroke="#c7e89b" stroke-dasharray="44 13" stroke-linecap="round" transform="rotate(-50 16 16)"/>
  <path d="M12.2 19.6c0-4.7 3.4-7.8 8.1-8.2-.2 4.8-3.3 8.2-8.1 8.2Z" fill="#c7e89b"/>
  <path d="M12.6 19.2 17 14.8" stroke-width="1.4" stroke-linecap="round" stroke="#153d2b"/>
</svg>`;
const CHECK = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#c7e89b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>`;

const BULLETS = [
  "Forecasts that must beat a simple baseline",
  "Food offered only to groups that can take it",
  "Counted once, after both sides confirm",
  "Tracks where waste goes, compost to landfill",
];

const HTML = `
<style>
  html, body { background: transparent !important; margin: 0; }
  body > *:not(#card) { display: none !important; }
  #card { position: fixed; inset: 0; color: #f3efe6; font-family: var(--font-geist-sans), system-ui, sans-serif; z-index: 2147483647; }
  .layer { position: absolute; left: 112px; width: 780px; display: none; }
  .show { display: block; }
  .brand { display: flex; align-items: center; gap: 26px; }
  .word { font-size: 74px; font-weight: 600; letter-spacing: -0.02em; line-height: 1; }
  .word i { font-style: normal; color: #c7e89b; }
  .tag { margin-top: 30px; font-family: var(--font-fraunces), Georgia, serif; font-size: 50px; line-height: 1.08; letter-spacing: -0.01em; }
  .tag em { color: #c7e89b; font-style: italic; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: 16px; font-size: 27px; line-height: 1.25; color: #e9e4d8; margin-bottom: 19px; }
  li svg { flex: none; }
  .mono { font-family: var(--font-geist-mono), ui-monospace, monospace; font-size: 18.5px; letter-spacing: 0.08em; color: #a9b5ad; text-transform: uppercase; line-height: 1.95; }
  .mono b { color: #c7e89b; font-weight: 600; }
  .repo { margin-top: 12px; font-family: var(--font-geist-mono), ui-monospace, monospace; font-size: 22px; color: #f3efe6; letter-spacing: 0.01em; }
  .repo i { font-style: normal; color: #c7e89b; }
</style>
<div id="card">
  <div class="layer" id="L1" style="top: 168px">
    <div class="brand">${MARK}<div class="word">REPLATE<i> AI</i></div></div>
    <div class="tag">Waste <em>less.</em> Rescue <em>more.</em><br/>Measure <em>everything.</em></div>
  </div>
  <div class="layer" id="L2" style="top: 440px">
    <ul>${BULLETS.map((t) => `<li>${CHECK}<span>${t}</span></li>`).join("")}</ul>
  </div>
  <div class="layer" id="L3" style="top: 676px">
    <div class="mono">Next.js 16 · React 19 · TypeScript · PostgreSQL + RLS<br/>FastAPI · scikit-learn · three.js · Claude API<br/><b>112 unit · 52 integration · 36 ML · 10 end-to-end tests</b></div>
    <div class="repo"><i>github.com/</i>shobalsabu668-tech/replate-ai</div>
  </div>
</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.evaluate((html) => document.body.insertAdjacentHTML("beforeend", html), HTML);
// The display font's variable lives on the marketing root, not on :root.
await page.evaluate(() => {
  const root = document.querySelector(".marketing-root");
  const v = root && getComputedStyle(root).getPropertyValue("--font-fraunces");
  if (v) document.getElementById("card").style.setProperty("--font-fraunces", v);
});
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
for (const id of ["L1", "L2", "L3"]) {
  await page.evaluate((id) => {
    for (const l of document.querySelectorAll(".layer")) l.classList.toggle("show", l.id === id);
  }, id);
  await page.screenshot({ path: `${OUT}${id}.png`, omitBackground: true });
}
// All three over the background colour, for checking.
await page.evaluate(() => {
  for (const l of document.querySelectorAll(".layer")) l.classList.add("show");
  document.getElementById("card").style.background = "#0b1410";
});
await page.screenshot({ path: `${OUT}preview.png` });
await browser.close();
console.log("end card layers written to", OUT);
