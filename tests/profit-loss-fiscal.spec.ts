import { test, expect } from "@playwright/test";
import { reportPeriod } from "../server/report-period";

test("Fiscal Year swaps in a fiscal year dropdown and follows each company's year end", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "director@lenog.demo", password: "LenogDemo2026!" } });
  const companies = await (await page.request.get("/api/companies")).json();
  await page.goto("/");
  await page.locator("nav").getByRole("button", { name: "Profit and Loss", exact: true }).click();
  const year = page.getByLabel("Financial year", { exact: true });
  const fiscal = page.getByRole("checkbox", { name: "Fiscal Year", exact: true });
  const table = page.getByRole("table", { name: "Profit and Loss account categories" });
  await expect(fiscal).not.toBeChecked();
  await year.selectOption("2020");
  await expect(table.locator("thead th.account-month-cell").first()).toHaveText("Jan 2020");
  const fiscalSelect = page.getByLabel("Fiscal year", { exact: true });
  // The period row is always present, so the table stays in place when Fiscal Year is toggled.
  const tableTop = (await table.boundingBox())!.y;
  await fiscal.check();
  await expect(year).toHaveCount(0);
  await expect(fiscalSelect).toBeEnabled();
  await expect(page.getByRole("status", { name: "Fiscal year period" })).toBeVisible();
  expect((await table.boundingBox())!.y).toBe(tableTop);
  for (const company of companies.slice(0, 2)) {
    await page.getByRole("tab", { name: company.short_name || company.name, exact: true }).click();
    await expect(fiscal).toBeChecked();
    await expect(year).toHaveCount(0);
    const expected = reportPeriod(0, company.year_end, undefined, company.year_end_year);
    const data = await (await page.request.get(`/api/profit-loss/monthly?company=${company.id}&fiscalYear=true&year=invalid`)).json();
    expect(data.period.start).toBe(expected.start);
    expect(data.period.end).toBe(expected.end);
    await expect(page.getByRole("status", { name: "Fiscal year period" })).toContainText(expected.label);
    await expect(table.locator("thead .account-month-cell")).toHaveText([...expected.months.map(m => m.label), "Total"]);
    await expect(table.locator('[data-report-total="net-profit-after-tax"] .account-month-cell')).toHaveText(
      [...data.netProfitAfterTaxTotals, data.netProfitAfterTaxTotals.reduce((t: number, v: string) => t + Number(v), 0)]
        .map((v: string | number) => Number(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  }
  // Choosing a fiscal year shows that year's period.
  const company = companies[1];
  const earlier = reportPeriod(0, company.year_end, undefined, 2024);
  await expect(fiscalSelect).toHaveValue(String(reportPeriod(0, company.year_end, undefined, company.year_end_year).year));
  await fiscalSelect.selectOption("2024");
  await expect(page.getByRole("status", { name: "Fiscal year period" })).toContainText(earlier.label);
  await expect(table.locator("thead .account-month-cell")).toHaveText([...earlier.months.map(m => m.label), "Total"]);
  const chosen = await (await page.request.get(`/api/profit-loss/monthly?company=${company.id}&fiscalYear=true&fiscalEndYear=2024`)).json();
  expect(chosen.period.start).toBe(earlier.start);
  await page.screenshot({ path: "test-results/profit-loss-fiscal.png" });
  await fiscal.uncheck();
  await expect(year).toBeEnabled();
  await expect(year).toHaveValue("2020");
  await expect(table.locator("thead th.account-month-cell").first()).toHaveText("Jan 2020");
  await expect(page.getByRole("status", { name: "Fiscal year period" })).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Calendar year period" })).toContainText("1 Jan 2020 – 31 Dec 2020");
  await year.selectOption("2035");
  await expect(table.locator("thead th.account-month-cell").first()).toHaveText("Jan 2035");
});
