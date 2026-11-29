// Renders transparent 1920×1080 PNG overlays: one per caption line, a chapter
// chip per app scene, and the backtest results card.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../../apps/web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "overlays");
fs.mkdirSync(OUT, { recursive: true });
const timings = JSON.parse(fs.readFileSync(path.join(HERE, "timings.json"), "utf8"));

export const CHAPTERS = {
  "s04-predict": ["1", "Predict", "forecast how much to cook"],
  "s05-list-match": ["2", "Rescue", "list surplus, match recipients"],
  "s06-recipient": ["2", "Rescue", "the recipient accepts and collects"],
  "s07-verify": ["3", "Measure", "dual confirmation"],
  "s08-waste": ["3", "Measure", "where the rest went"],
  "s09-analyst": ["", "AI Analyst", "answers from your own data"],
  "s10-admin": ["", "Administration", "verification and audit log"],
};

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@500&display=block');
  * { margin: 0; box-sizing: border-box; }
  html, body { width: 1920px; height: 1080px; background: transparent; font-family: Geist, system-ui, sans-serif; }
  .cap { position: absolute; left: 50%; bottom: 46px; transform: translateX(-50%); max-width: 1560px; width: max-content;
         padding: 16px 30px 18px; border-radius: 16px; background: rgba(7, 20, 14, 0.84); color: #f6f3ec;
         font-size: 34px; line-height: 1.34; font-weight: 500; text-align: center; letter-spacing: 0.002em;
         box-shadow: 0 8px 30px rgba(0,0,0,0.28); }
  .chip { position: absolute; left: 50%; top: 22px; transform: translateX(-50%); display: flex; align-items: center; gap: 14px;
          padding: 11px 22px 11px 12px; border-radius: 999px; background: rgba(11, 31, 22, 0.92); color: #f3efe6;
          font-size: 24px; font-weight: 500; box-shadow: 0 6px 24px rgba(0,0,0,0.25); white-space: nowrap; }
  .chip .n { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: #c7e89b; color: #0b1f16; font-weight: 600; font-size: 21px; }
  .chip .t { color: #c7e89b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; font-size: 21px; }
  .chip .d { color: rgba(243,239,230,0.85); }
  .card { position: absolute; right: 64px; top: 250px; width: 640px; padding: 26px 30px 28px; border-radius: 20px;
          background: rgba(11, 31, 22, 0.95); color: #f3efe6; box-shadow: 0 18px 60px rgba(0,0,0,0.35); border: 1px solid rgba(199,232,155,0.35); }
  .card .k { font-family: "Geist Mono", monospace; font-size: 17px; letter-spacing: 0.12em; text-transform: uppercase; color: #c7e89b; }
  .card .sub { margin-top: 6px; font-size: 20px; color: rgba(243,239,230,0.7); }
  .card .row { display: flex; justify-content: space-between; align-items: baseline; gap: 20px; margin-top: 18px; padding-top: 16px; border-top: 1px solid rgba(243,239,230,0.14); }
  .card .row .l { font-size: 22px; color: rgba(243,239,230,0.85); }
  .card .row .v { font-size: 30px; font-weight: 600; color: #f3efe6; white-space: nowrap; }
  .card .row .v small { font-size: 19px; font-weight: 500; color: rgba(243,239,230,0.7); }
  .card .note { margin-top: 18px; font-size: 17px; color: #e3a23b; }
`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.setContent(`<html><head><style>${css}</style></head><body><div id="root"></div></body></html>`);
await page.evaluate(() => document.fonts.ready);

async function render(html, file) {
  await page.evaluate((h) => { document.getElementById("root").innerHTML = h; }, html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, file), omitBackground: true });
}
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

for (const [scene, t] of Object.entries(timings)) {
  for (let i = 0; i < t.cues.length; i++) await render(`<div class="cap">${esc(t.cues[i].cap)}</div>`, `cap-${scene}-${i}.png`);
}
for (const [scene, [n, title, desc]] of Object.entries(CHAPTERS)) {
  await render(`<div class="chip">${n ? `<span class="n">${n}</span>` : `<span class="n">AI</span>`}<span class="t">${esc(title)}</span><span class="d">${esc(desc)}</span></div>`, `chip-${scene}.png`);
}
await render(`<div class="card">
  <p class="k">Walk-forward backtest</p>
  <p class="sub">10 weekly origins · 350 dish-days the model never saw</p>
  <div class="row"><span class="l">Overproduction vs the kitchen's habit</span><span class="v">−33% <small>portions</small> · −22% <small>kg</small></span></div>
  <div class="row"><span class="l">Unmet demand</span><span class="v">−15% <small>portions</small> · −12% <small>kg</small></span></div>
  <div class="row"><span class="l">Forecast error (WAPE)</span><span class="v">10.7% <small>vs 12.1% baseline</small></span></div>
  <p class="note">Synthetic data · default 80% service level · see the model card</p>
</div>`, "card-backtest.png");
await browser.close();
console.log("overlays written to", OUT);
