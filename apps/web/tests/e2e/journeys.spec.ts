import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { adminCredentials, demoPassword, expectToast, fillOrganization, login, newSession, signUp, suffix } from "./helpers";

/**
 * Mandatory acceptance journeys (A: business, B: recipient, C: forecasting,
 * D: administration), exercised end-to-end through the UI against a real
 * database. A brand-new business and recipient are registered so the flow
 * does not depend on demo data.
 */
const businessName = `E2E Bistro ${suffix}`;
const recipientName = `E2E Food Hub ${suffix}`;
const businessEmail = `e2e-business-${suffix}@test.replate`;
const recipientEmail = `e2e-recipient-${suffix}@test.replate`;
const listingTitle = `E2E vegetable stew ${suffix}`;

test.describe.serial("REPLATE AI acceptance journeys", () => {
  test("Journey A (part 1) — a business registers and creates its organization", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    await signUp(page, "E2E Business Owner", businessEmail);
    await page.getByRole("button", { name: /Food business/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await fillOrganization(page, { name: businessName, typeLabel: "Business type", type: "Restaurant", lat: "51.5074", lng: "-0.1278" });
    await page.getByRole("button", { name: "Create organization" }).click();
    await page.waitForURL("**/app/business/overview?welcome=1");
    await expect(page.getByText("Your organization has been created")).toBeVisible();
    await expect(page.getByText("Pending verification.")).toBeVisible();
    await context.close();
  });

  test("Journey B (part 1) — a recipient registers with capacity and compatibility", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    await signUp(page, "E2E Recipient Coordinator", recipientEmail);
    await page.getByRole("button", { name: /Recipient organization/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await fillOrganization(page, { name: recipientName, typeLabel: "Organization type", type: "Community kitchen", lat: "51.5150", lng: "-0.1300" });
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Receiving capabilities" })).toBeVisible();
    // Collect any day, any time, so the test does not depend on the clock.
    for (const day of ["Sat", "Sun"]) await page.getByRole("group", { name: "Pickup days" }).getByRole("button", { name: day }).click();
    await page.getByLabel("From").fill("00:00");
    await page.getByLabel("Until").fill("23:59");
    await page.getByRole("button", { name: "Create organization" }).click();
    await page.waitForURL("**/app/recipient/overview?welcome=1");
    await expect(page.getByText("Your organization has been created")).toBeVisible();
    await context.close();
  });

  test("Journey D — an administrator verifies organizations and inspects activity", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const admin = adminCredentials();
    await login(page, admin.email, admin.password);
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();
    for (const name of [businessName, recipientName]) {
      await page.goto("/admin/organizations?status=pending");
      await page.getByRole("link", { name }).click();
      await page.getByRole("button", { name: "Verify" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Verify" }).click();
      await expectToast(page, "Organization status updated");
      await expect(page.getByText("Verified", { exact: true }).first()).toBeVisible();
    }
    await page.goto("/admin/listings");
    await expect(page.getByRole("heading", { name: "Listings" })).toBeVisible();
    await page.goto("/admin/donations");
    await expect(page.getByRole("heading", { name: "Donations" })).toBeVisible();
    await page.goto("/admin/audit-logs?entity=organizations");
    await expect(page.getByText("organizations.update").first()).toBeVisible();
    await context.close();
  });

  let donationUrl = "";

  test("Journey A (part 2) — the business lists surplus, reviews matches and sends an offer", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const { PASSWORD } = await import("./helpers");
    await login(page, businessEmail, PASSWORD);
    await page.goto("/app/business/surplus/new");
    await page.getByLabel("Title").fill(listingTitle);
    await page.getByLabel("Quantity").fill("12");
    await page.getByLabel("Ingredients").fill("Carrots, potatoes, onion, vegetable stock");
    await page.getByRole("checkbox", { name: /None of the 14 listed allergens/ }).check();
    await page.getByRole("checkbox", { name: /allergen information above is complete/ }).check();
    await page.getByRole("checkbox", { name: /prepared, stored and handled/ }).check();
    await page.getByRole("button", { name: "Publish to recipients" }).click();
    await page.waitForURL(/\/app\/business\/surplus\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: listingTitle })).toBeVisible();
    await expect(page.getByText("Available", { exact: true }).first()).toBeVisible();

    // Match AI ranks the new recipient; send it an offer.
    const card = page.locator("li").filter({ hasText: recipientName }).filter({ has: page.getByRole("button", { name: "Send offer" }) });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Send offer" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Send offer" }).click();
    await expectToast(page, "Offer sent");
    await expect(page.getByText("Offer pending").first()).toBeVisible();
    await context.close();
  });

  test("Journey B (part 2) — the recipient reviews matches, accepts the offer and confirms collection", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const { PASSWORD } = await import("./helpers");
    await login(page, recipientEmail, PASSWORD);
    await page.goto("/app/recipient/matches");
    await expect(page.getByRole("heading", { name: "Available food" })).toBeVisible();
    await expect(page.getByText(listingTitle).first()).toBeVisible();

    await page.goto("/app/recipient/donations?tab=offers");
    const offer = page.locator("li").filter({ hasText: listingTitle });
    await offer.getByRole("button", { name: "Accept" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Accept" }).click();
    await page.waitForURL(/\/app\/donations\/[0-9a-f-]{36}$/);
    donationUrl = new URL(page.url()).pathname;

    await page.getByRole("button", { name: "Schedule pickup" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Save pickup time" }).click();
    await expectToast(page, "Pickup scheduled");
    await page.getByRole("button", { name: "Confirm collection" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await expectToast(page, /Waiting for the other organization/);
    // The toast also says "Waiting for the other organization", so match the page text only.
    await expect(page.getByText(/You have confirmed\. Waiting for .* to confirm/)).toBeVisible();
    await context.close();
  });

  test("Journey A (part 3) — the business confirms handover and sees updated analytics", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const { PASSWORD } = await import("./helpers");
    await login(page, businessEmail, PASSWORD);
    await page.goto(donationUrl);
    await page.getByRole("button", { name: "Confirm handover" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await expectToast(page, "recorded as redistributed");
    await expect(page.getByText("12 kg verified as redistributed")).toBeVisible();
    await page.goto("/app/business/analytics?range=7d");
    const redistributed = page.locator("div").filter({ hasText: /^Redistributed food/ }).first();
    await expect(redistributed).toContainText("12 kg");
    await context.close();
  });

  test("Journey B (part 3) — the recipient sees the received food in its history", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const { PASSWORD } = await import("./helpers");
    await login(page, recipientEmail, PASSWORD);
    await page.goto("/app/recipient/donations?tab=completed");
    await expect(page.getByText(listingTitle)).toBeVisible();
    await expect(page.getByText("12 kg verified")).toBeVisible();
    await page.goto("/app/recipient/impact?range=7d&unit=kg");
    await expect(page.locator("div").filter({ hasText: /^Received \(verified\)/ }).first()).toContainText("12 kg");
    await context.close();
  });

  test("Journey C — forecasting: upload a CSV, train, evaluate and get recommendations", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const { PASSWORD } = await import("./helpers");
    await login(page, businessEmail, PASSWORD);
    // 70 days of a weekly-seasonal series ending yesterday.
    const rows = ["date,menu_item,quantity_prepared,quantity_served,unit,food_category"];
    const today = new Date();
    for (let i = 70; i >= 1; i -= 1) {
      const d = new Date(today.getTime() - i * 86_400_000);
      const served = 40 + (d.getUTCDay() === 5 ? 15 : 0) + (i % 3);
      rows.push(`${d.toISOString().slice(0, 10)},Vegetable stew,${served + 8},${served},portions,prepared_meals`);
    }
    rows.push("not-a-date,Vegetable stew,10,5,portions,prepared_meals");
    const file = path.join(os.tmpdir(), `replate-e2e-${suffix}.csv`);
    fs.writeFileSync(file, rows.join("\n"));

    await page.goto("/app/business/forecasts", { waitUntil: "networkidle" });
    // Ensure the upload control is hydrated before choosing a file.
    await expect(page.getByRole("button", { name: "Validate & import" })).toBeDisabled();
    await page.locator('input[type="file"][accept*=".csv"]').setInputFiles(file);
    await expect(page.getByText(path.basename(file))).toBeVisible();
    await page.getByRole("button", { name: "Validate & import" }).click();
    const summary = page.getByRole("status").filter({ hasText: /rows imported/ });
    await expect(summary).toContainText(/70\s*rows imported/);
    await expect(summary).toContainText(/1\s*rejected/);

    await page.getByRole("button", { name: "Train & forecast" }).click();
    await expect(page.getByRole("heading", { name: "Model evaluation" })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText("Historical average (baseline)").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Forecasts and preparation recommendations" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Vegetable stew" }).first()).toBeVisible();
    fs.rmSync(file, { force: true });
    await context.close();
  });

  test("Journey E — the business records waste and where it went, and sees it on the recovery hierarchy", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    const { PASSWORD } = await import("./helpers");
    await login(page, businessEmail, PASSWORD);
    await page.goto("/app/business/waste-logs", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Record waste" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Food item").fill("Vegetable stew");
    await dialog.getByLabel("Discarded").fill("3");
    await dialog.getByLabel("Where it went").click();
    await page.getByRole("option", { name: "Compost" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expectToast(page, "Waste recorded");
    await expect(page.getByRole("cell", { name: "Compost" })).toBeVisible();
    // The only log has a destination that keeps food out of disposal.
    await expect(page.locator("div").filter({ hasText: /^Diverted from disposal/ }).first()).toContainText("100%");

    // Analytics: 12 kg redistributed (Journey A) + 3 kg composted, nothing disposed.
    await page.goto("/app/business/analytics?range=7d&unit=kg");
    const hierarchy = page.locator("section").filter({ has: page.getByRole("heading", { name: "Food recovery hierarchy" }) });
    await expect(hierarchy).toContainText("100%");
    await expect(hierarchy).toContainText("Recover: animal feed, compost, digestion");
    await expect(hierarchy).toContainText("3 kg");
    await context.close();
  });

  test("Security — the business cannot open the administration area or another organization's donation", async ({ browser }) => {
    const { page, context } = await newSession(browser);
    await login(page, "business.demo@replate.example", demoPassword());
    await page.goto("/admin");
    await expect(page.getByText("This area isn't available to your account")).toBeVisible();
    await page.goto(donationUrl);
    await expect(page.getByText("This page isn't on the menu")).toBeVisible();
    await context.close();
  });
});
