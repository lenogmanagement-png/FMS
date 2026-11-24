import { test, expect } from "@playwright/test";

test("Profit and Loss retains its category order, month columns and clean account labels", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  await expect(table.locator(".account-category-row th")).toHaveText(
    ["Sales", "Sales Adjustment", "Cost of Goods Sold", "Other Income", "Expenses", "Tax"].map(n => new RegExp(`^${n} \\(\\d+\\)$`)));
  await expect(table.locator(".account-parent-label")).toHaveCount(0);
  await expect(page.getByRole("tabpanel").getByRole("heading")).toHaveCount(0);
  await expect(page.getByRole("tabpanel")).not.toContainText("Accounts from Chart of Accounts");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  for (const year of ["2025", "2027"]) {
    await page.getByLabel("Financial year", { exact: true }).selectOption(year);
    await expect(table.locator("thead .account-month-cell")).toHaveText(months.map(m => `${m} ${year}`));
    await expect(table.locator(".account-category-row .account-month-cell")).toHaveText(Array(72).fill(""));
    await expect(table.locator(".account-category-row .account-month-cell[title]")).toHaveCount(0);
    await expect(table.locator('tbody[aria-label="Sales"] .account-subtotal-row .account-month-cell')).toHaveCount(12);
    await expect(table.locator('tbody[aria-label="Sales Adjustment"] .account-subtotal-row:not(.account-combined-total-row) .account-month-cell')).toHaveCount(12);
    await expect(table.locator(".account-combined-total-row .account-month-cell")).toHaveCount(12);
  }
  const total = await table.locator(".account-combined-total-row").boundingBox();
  const totalLabels = table.locator(".account-subtotal-row th");
  expect(await totalLabels.count()).toBeGreaterThan(3);
  for (const label of await totalLabels.all()) {
    await expect(label).toHaveCSS("text-transform", "uppercase");
  }
  const costHeading = await table.locator('tbody[aria-label="Cost of Goods Sold"] .account-category-row').boundingBox();
  expect(costHeading!.y - (total!.y + total!.height)).toBeGreaterThanOrEqual(19);
  await page.screenshot({ path: "test-results/profit-loss-categories.png" });
});
