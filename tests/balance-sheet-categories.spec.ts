import { test, expect } from "@playwright/test";

test("Balance Sheet shows seven shared categories with month columns and report controls", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Balance Sheet", exact: true }).click();
  const table = page.getByRole("table", { name: "Balance Sheet account categories" });
  await expect(table.locator(".account-category-row th")).toHaveText(
    ["Current Asset", "Non-Current Asset", "Other Asset", "Current Liability", "Non-Current Liability", "Capital", "Retained Earnings"]
      .map(n => new RegExp(`^${n} \\(\\d+\\)$`)));
  await expect(table.locator("thead .account-month-cell")).toHaveCount(12);
  await expect(table.locator("thead th")).not.toContainText(["Account type"]);
  for (const name of ["View", "Financial year", "Breakdown level"]) await expect(page.getByLabel(name, { exact: true })).toBeVisible();
  await expect(page.getByLabel("Fiscal Year")).toBeVisible();
  await expect(page.getByLabel("Include zero")).toBeVisible();
  await expect(page.getByRole("button", { name: "Collapse all" })).toBeVisible();
  await expect(table.locator("[data-category-total]")).toHaveCount(7);
  await page.getByLabel("View", { exact: true }).selectOption("quarterly");
  await expect(table.locator("thead .account-month-cell")).toHaveCount(4);
  await page.getByLabel("Breakdown level").selectOption("1");
  await expect(table.locator("tr[data-account-code]")).toHaveCount(0);
  await page.screenshot({ path: "/tmp/bs2.png" });
  await page.getByRole("button", { name: "Expand all" }).click();
  await table.getByRole("button", { name: "Collapse Non-Current Liability", exact: true }).click();
  await expect(table.getByRole("button", { name: "Expand Non-Current Liability", exact: true })).toHaveAttribute("aria-expanded", "false");
});
