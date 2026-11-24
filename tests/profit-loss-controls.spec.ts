import { test, expect } from "@playwright/test";

test("Profit and Loss controls expand all parents and filter zero months", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  // Browser-only fixture: no financial or shared-account records are changed.
  await page.route("**/api/profit-loss/monthly?*", async route => {
    const response = await route.fetch();
    const data = await response.json();
    const zeros = () => Array(12).fill("0.00");
    for (const code of Object.keys(data.accounts)) data.accounts[code] = zeros();
    for (const key of Object.keys(data)) if (key.endsWith("Totals")) data[key] = zeros();
    if (new URL(route.request().url()).searchParams.get("year") === "2026") {
      data.accounts["602-1100"][0] = "50.00";
      data.accounts["602-1200"][0] = "-50.00";
      data.accounts["500-1000"][0] = "10.00";
      data.accounts["500-1000"][1] = "-10.00";
      data.accounts["950-0000"][0] = "-12.00";
      data.salesTotals = [...data.accounts["500-1000"]];
      data.salesAndAdjustmentsTotals = [...data.salesTotals];
      data.grossProfitTotals = [...data.salesTotals];
      data.netProfitBeforeTaxTotals = [...data.salesTotals];
      data.taxTotals = [...data.accounts["950-0000"]];
      data.netProfitAfterTaxTotals = ["22.00", "-10.00", ...Array(10).fill("0.00")];
    }
    await route.fulfill({ response, json: data });
  });
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  await page.getByLabel("Financial year", { exact: true }).selectOption("2026");
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  const zero = page.getByRole("checkbox", { name: "Include zero", exact: true });
  await expect(zero).toBeChecked();
  const yearBounds = await page.getByLabel("Financial year", { exact: true }).boundingBox();
  const collapseBounds = await page.getByRole("button", { name: "Collapse all", exact: true }).boundingBox();
  expect(Math.abs(yearBounds!.height - collapseBounds!.height)).toBeLessThan(1);
  expect(Math.abs(yearBounds!.y - collapseBounds!.y)).toBeLessThan(1);
  const buttonFontSize = await page.getByRole("button", { name: "Collapse all", exact: true })
    .evaluate(element => getComputedStyle(element).fontSize);
  for (const name of ["Fiscal Year", "Include zero"]) {
    const labelFontSize = await page.getByRole("checkbox", { name, exact: true })
      .evaluate(element => getComputedStyle(element.closest("label")!).fontSize);
    expect(labelFontSize).toBe(buttonFontSize);
  }
  await expect(table.locator('[data-account-code="602-1100"]')).toBeVisible();
  await page.getByRole("button", { name: "Collapse all", exact: true }).click();
  await expect(table.locator("[data-account-code]:not([data-depth='0'])")).toHaveCount(0);
  await expect(table.locator('[data-account-code="602-0000"]')).toBeVisible();
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  await expect(table.locator('[data-account-code="602-1100"]')).toBeVisible();
  await table.getByRole("button", { name: "Collapse account 602-1000", exact: true }).click();
  await page.getByRole("button", { name: "Expand all", exact: true }).click();
  await expect(table.locator('[data-account-code="602-1100"]')).toBeVisible();
  await zero.uncheck();
  await expect(table.locator('[data-account-code="602-1100"]')).toBeVisible();
  await expect(table.locator('[data-account-code="602-1200"]')).toBeVisible();
  await expect(table.locator('[data-account-code="602-1000"]')).toBeVisible();
  await expect(table.locator('[data-account-code="602-1300"]')).toHaveCount(0);
  await expect(table.locator('[data-account-code="500-1000"]')).toBeVisible();
  await expect(table.locator('[data-account-code="950-0000"]')).toBeVisible();
  await expect(table.locator('[data-subtotal-for="602-1000"]')).toHaveCount(0);
  await expect(table.locator('[data-category-total="cost-of-goods-sold"]')).toHaveCount(0);
  await expect(table.locator('[data-category-total="tax"]')).toBeVisible();
  await page.getByLabel("Financial year", { exact: true }).selectOption("2025");
  await expect(zero).not.toBeChecked();
  await expect(table.locator("[data-account-code]")).toHaveCount(0);
  await expect(table.locator(".account-subtotal-row")).toHaveCount(0);
  await page.getByLabel("Financial year", { exact: true }).selectOption("2026");
  await expect(table.locator('[data-account-code="500-1000"]')).toBeVisible();
  await zero.check();
  await expect(table.locator('[data-account-code="602-1300"]')).toBeVisible();
  await page.screenshot({ path: "test-results/profit-loss-controls.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Collapse all", exact: true })).toBeVisible();
  await expect(zero).toBeVisible();
});
