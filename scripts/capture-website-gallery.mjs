import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(root, "docs", "website-gallery");
const baseUrl = process.env.WEBSITE_BASE_URL ?? "http://localhost:3000";

const captures = [
  { file: "01-home-hero.png", route: "/", chapter: 0, title: "Home — opening" },
  { file: "02-home-problem.png", route: "/", chapter: 1, title: "Home — the problem" },
  { file: "03-home-predict.png", route: "/", chapter: 2, title: "Home — Predict AI" },
  { file: "04-home-rescue.png", route: "/", chapter: 3, title: "Home — Rescue" },
  { file: "05-home-handover.png", route: "/", chapter: 4, title: "Home — verified handover" },
  { file: "06-home-closing.png", route: "/", chapter: 5, title: "Home — closing" },
  { file: "07-how-it-works.png", route: "/how-it-works", title: "How it works" },
  { file: "08-for-businesses.png", route: "/for-businesses", title: "For businesses" },
  { file: "09-for-recipients.png", route: "/for-recipients", title: "For recipients" },
  { file: "10-impact.png", route: "/impact", title: "Impact" },
  { file: "11-about.png", route: "/about", title: "About REPLATE AI" },
];

await fs.mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(60_000);

  for (const capture of captures) {
    await page.goto(new URL(capture.route, baseUrl).href, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    if (capture.chapter !== undefined) {
      const chapter = page.locator(`section[data-stage-chapter="${capture.chapter}"]`);
      await chapter.waitFor({ state: "visible" });
      await chapter.evaluate((element) => {
        window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY);
      });
      await page.waitForTimeout(350);
    } else {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
    }
    await page.screenshot({ path: path.join(outputDir, capture.file), animations: "disabled" });
    console.log(`Saved ${capture.file}: ${capture.title}`);
  }

  await context.close();

  const thumbnailContext = await browser.newContext({
    viewport: { width: 1440, height: 810 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const thumbnailPage = await thumbnailContext.newPage();
  await thumbnailPage.goto(new URL("/", baseUrl).href, { waitUntil: "networkidle" });
  await thumbnailPage.evaluate(() => document.fonts.ready);
  await thumbnailPage.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await thumbnailPage.evaluate(() => window.scrollTo(0, 0));
  await thumbnailPage.waitForTimeout(350);
  await thumbnailPage.screenshot({
    path: path.join(outputDir, "website-thumbnail.png"),
    animations: "disabled",
  });
  await thumbnailContext.close();
  console.log("Saved website-thumbnail.png: 1440 × 810 featured home-page thumbnail");
} finally {
  await browser.close();
}
