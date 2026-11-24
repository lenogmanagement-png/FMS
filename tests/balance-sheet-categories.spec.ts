import { test, expect } from "@playwright/test";

test("Balance Sheet retains seven shared categories without monthly columns", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Balance Sheet", exact: true }).click();
  const table = page.getByRole("table", { name: "Balance Sheet account categories" });
  await expect(table.locator(".account-category-row th")).toHaveText(
    ["Current Asset", "Non-Current Asset", "Other Asset", "Current Liability", "Non-Current Liability", "Capital", "Retained Earnings"]
      .map(n => new RegExp(`^${n} \\(\\d+\\)$`)));
  await expect(table.locator("thead .account-month-cell")).toHaveCount(0);
  await table.getByRole("button", { name: "Collapse Non-Current Liability", exact: true }).click();
  await expect(table.getByRole("button", { name: "Expand Non-Current Liability", exact: true })).toHaveAttribute("aria-expanded", "false");
});
