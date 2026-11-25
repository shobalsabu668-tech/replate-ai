import { expect, type Browser, type Page } from "@playwright/test";

export const PASSWORD = "E2e-Password-2026";
export const suffix = Date.now().toString(36);

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60_000 });
}

export async function newSession(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

export async function signUp(page: Page, name: string, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Your full name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/onboarding", { timeout: 60_000 });
}

/** Choose an option in a Radix Select identified by its label. */
export async function selectOption(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

export async function fillOrganization(page: Page, opts: { name: string; typeLabel: string; type: string; lat: string; lng: string }) {
  await page.getByLabel("Organization name").fill(opts.name);
  await selectOption(page, opts.typeLabel, opts.type);
  await page.getByLabel("Contact phone").fill("+44 20 7946 0000");
  await page.getByLabel("Address").fill("10 Test Road");
  await page.getByLabel("City").fill("London");
  await page.getByLabel("Postal code").fill("N1 9GU");
  await page.getByLabel("Latitude").fill(opts.lat);
  await page.getByLabel("Longitude").fill(opts.lng);
}

export async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();
}

export function adminCredentials() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) throw new Error("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD must be set (run npm run setup && npm run db:seed).");
  return { email, password };
}

export function demoPassword() {
  const p = process.env.DEMO_ACCOUNT_PASSWORD;
  if (!p) throw new Error("DEMO_ACCOUNT_PASSWORD must be set.");
  return p;
}
