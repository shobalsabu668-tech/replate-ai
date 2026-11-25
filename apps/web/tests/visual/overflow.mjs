#!/usr/bin/env node
// Lists the elements that extend past the viewport (horizontal overflow culprits).
//   node tests/visual/overflow.mjs --base http://localhost:3300 --login email:password --pages /a,/b --width 390
import { chromium } from "@playwright/test";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, arr) => (cur.startsWith("--") ? [...acc, [cur.slice(2), arr[i + 1]]] : acc), []),
);
const base = args.base ?? "http://localhost:3200";
const width = Number(args.width ?? 390);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
if (args.login) {
  const [email, password] = args.login.split(":");
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
await page.setViewportSize({ width, height: 900 });
for (const p of (args.pages ?? "/").split(",")) {
  await page.goto(`${base}${p}`, { waitUntil: "networkidle" });
  const culprits = await page.evaluate((vw) => {
    const out = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && r.width > 0) {
        // Report only the outermost offender of each subtree.
        const parent = el.parentElement?.getBoundingClientRect();
        if (parent && parent.right > vw + 1) continue;
        const cls = typeof el.className === "string" ? el.className.slice(0, 120) : "";
        out.push(`${el.tagName.toLowerCase()} right=${Math.round(r.right)} w=${Math.round(r.width)} .${cls} "${(el.textContent ?? "").trim().slice(0, 50)}"`);
      }
    }
    return out.slice(0, 12);
  }, width);
  console.log(`\n${p} @${width}`);
  for (const c of culprits) console.log("  ", c);
}
await browser.close();
