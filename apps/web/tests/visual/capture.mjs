#!/usr/bin/env node
// Visual capture tool: screenshots pages at representative widths and reports
// horizontal overflow and browser console errors.
//
//   node tests/visual/capture.mjs --base http://localhost:3200 --out ../../docs/screenshots \
//        --login business.demo@replate.example:Password --pages /,/login --widths 1440,390
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, arr) => (cur.startsWith("--") ? [...acc, [cur.slice(2), arr[i + 1]]] : acc), []),
);
const base = args.base ?? "http://localhost:3200";
const out = path.resolve(args.out ?? "test-results/visual");
const pages = (args.pages ?? "/").split(",");
const widths = (args.widths ?? "1440,1024,768,390").split(",").map(Number);
const fullPage = args.full !== "false";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ deviceScaleFactor: 1 });
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (msg) => msg.type() === "error" && consoleErrors.push(`${page.url()}: ${msg.text()}`));
page.on("pageerror", (err) => consoleErrors.push(`${page.url()}: ${err.message}`));

if (args.login) {
  const [email, password] = args.login.split(":");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
}

const report = [];
for (const p of pages) {
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 900 });
    const res = await page.goto(`${base}${p}`, { waitUntil: "networkidle", timeout: 120_000 });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const name = `${(p === "/" ? "home" : p.replace(/^\//, "").replace(/[/?=&]/g, "_"))}-${w}.png`;
    await page.screenshot({ path: path.join(out, name), fullPage });
    report.push({ page: p, width: w, status: res?.status(), overflowPx: overflow, file: name });
  }
}
await browser.close();
console.table(report);
if (consoleErrors.length) {
  console.log("Console errors:");
  for (const e of [...new Set(consoleErrors)].slice(0, 30)) console.log(" -", e);
}
const bad = report.filter((r) => r.overflowPx > 0 || (r.status ?? 0) >= 400);
process.exitCode = bad.length ? 1 : 0;
